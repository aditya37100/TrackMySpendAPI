const express = require("express");
const router = express.Router();
const sharp = require("sharp");
const Tesseract = require("tesseract.js");
const multer = require("multer");
const textractService = require("../utils/textractService");
const ocrSpaceService = require("../utils/ocrSpaceService");
const mixtralService = require("../utils/mixtralService");
const tokenVerificationMiddleware = require('../middlewares/tokenauth');
const { ocrRateLimiter } = require('../middlewares/rateLimit');

// Apply authentication middleware to all routes
router.use(tokenVerificationMiddleware);

//Configure multer for file uploads
 const upload = multer({
   storage: multer.memoryStorage(),
   limits: {
     fileSize: 10 * 1024 * 1024, // 10MB limit
   },
   fileFilter: (req, file, cb) => {
     if (file.mimetype.startsWith('image/')) {
       cb(null, true);
     } else {
       cb(new Error('Only image files are allowed'), false);
     }
   }
 });

/**
 * @swagger
 * /ocr/advanced:
 *   post:
 *     summary: Extract and parse receipt data using AWS Textract and Mixtral AI
 *     description: Upload a receipt image and get structured data extracted using advanced OCR and AI parsing
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               image:
 *                 type: string
 *                 format: binary
 *                 description: Receipt image file
 *     responses:
 *       200:
 *         description: Successfully extracted and parsed receipt data
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     amount:
 *                       type: number
 *                     currency:
 *                       type: string
 *                     merchant:
 *                       type: string
 *                     date:
 *                       type: string
 *                     time:
 *                       type: string
 *                     category:
 *                       type: string
 *                     payment_method:
 *                       type: string
 *                     upi_id:
 *                       type: string
 *                     transaction_id:
 *                       type: string
 *                     confidence:
 *                       type: number
 *                 rawText:
 *                   type: string
 *                 s3Key:
 *                   type: string
 *       400:
 *         description: Bad request - invalid image or missing file
 *       500:
 *         description: Internal server error
 */

function inferCategory(text) {
  const t = text.toLowerCase();
  if (/coffee|cafe|brew|restaurant|food|swiggy|zomato|pizza|burger|bakery|dining/.test(t)) return 'Food & Dining';
  if (/uber|ola|rapido|metro|fuel|petrol|diesel|bus|train|flight|irctc/.test(t)) return 'Transportation';
  if (/amazon|flipkart|myntra|store|mart|mall|shop|supermarket|grocery/.test(t)) return 'Shopping';
  if (/netflix|spotify|movie|bookmyshow|prime|hotstar|gaming/.test(t)) return 'Entertainment';
  if (/pharmacy|apollo|medplus|hospital|clinic|doctor|health/.test(t)) return 'Healthcare';
  if (/electricity|water|gas|jio|airtel|vi|broadband|wifi|recharge|bill/.test(t)) return 'Utilities';
  if (/school|college|tuition|course|udemy|coursera|book/.test(t)) return 'Education';
  return 'Other';
}

// Lightweight regex fallback parser when AWS Textract / Mixtral AI are unavailable
function parseReceiptFallback(ocrText) {
  const lines = ocrText.split('\n').map((l) => l.trim()).filter(Boolean);
  const full = lines.join('\n');
  const isExpense = !/credited\s+to|received\s+from/i.test(full);

  let toParty = '';
  let fromParty = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const toSame = line.match(/^(?:To|Paid\s+to)\s*:?\s+(.+)$/i);
    if (toSame && !toParty) { toParty = toSame[1].trim(); continue; }
    if (/^(?:To|Paid\s+to)\s*:?$/i.test(line) && lines[i + 1] && !toParty) { toParty = lines[i + 1].trim(); continue; }
    const fromSame = line.match(/^(?:From|Received\s+from)\s*:?\s+(.+)$/i);
    if (fromSame && !fromParty) { fromParty = fromSame[1].trim(); continue; }
    if (/^(?:From|Received\s+from)\s*:?$/i.test(line) && lines[i + 1] && !fromParty) { fromParty = lines[i + 1].trim(); }
  }

  let amount = 0;
  const txIdx = lines.findIndex((l) => /transaction\s*id|txn\s*id/i.test(l));
  const amountLines = txIdx === -1 ? lines : lines.slice(0, txIdx);

  // Prefer explicit TOTAL / Grand Total / Amount Paid lines first
  for (const line of amountLines) {
    if (/\b(?:grand\s*total|total|amount\s*paid)\b/i.test(line)) {
      const m = line.match(/(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)/i);
      if (m) {
        const val = parseFloat(m[1].replace(/,/g, ''));
        if (val > 0 && val < 1000000) { amount = val; break; }
      }
    }
  }

  if (!amount) {
    for (const line of amountLines) {
      if (/\d{1,2}[-/]\d{1,2}[-/]\d{4}|\+91|@/i.test(line)) continue;
      const m = line.match(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/i);
      if (m) {
        const val = parseFloat(m[1].replace(/,/g, ''));
        if (val > 0 && val < 1000000) { amount = val; break; }
      }
    }
  }

  // Fallback for OCR misreading ₹ (e.g. "450.00" or "€450.00" or "F450.00")
  if (!amount) {
    for (const line of amountLines) {
      if (/\d{1,2}[-/]\d{1,2}[-/]\d{4}|\+91|@|successful|completed|paid\s+on/i.test(line)) continue;
      const m = line.match(/^[^\d]{0,2}\s*([\d,]+(?:\.\d{1,2})?)$/);
      if (m) {
        const val = parseFloat(m[1].replace(/,/g, ''));
        if (val > 0 && val < 1000000) { amount = val; break; }
      }
    }
  }

  let date = '';
  let time = '';
  const dt = full.match(/(\d{1,2}[-/]\d{1,2}[-/]\d{4})(?:,?\s*(\d{1,2}:\d{2}\s*(?:am|pm)?))?/i);
  if (dt) {
    const [, d, m, y] = dt[1].match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    date = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    if (dt[2]) {
      const tm = dt[2].match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
      if (tm) {
        let h = parseInt(tm[1], 10);
        if (tm[3]?.toLowerCase() === 'pm' && h < 12) h += 12;
        if (tm[3]?.toLowerCase() === 'am' && h === 12) h = 0;
        time = `${String(h).padStart(2, '0')}:${tm[2]}`;
      }
    }
  }

  const headerMerchant = lines.find((l) =>
    l.length >= 3 && !/^[-_=.\s]+$|^(?:tm|date|total|payment\s+successful)$/i.test(l) && !/^\d/.test(l)
  ) || '';
  const merchant = isExpense ? (toParty || fromParty || headerMerchant) : (fromParty || toParty || headerMerchant);
  return {
    name: merchant,
    merchant,
    isExpense,
    amount: String(amount || 0),
    date,
    time,
    description: '',
    category: inferCategory(`${merchant} ${full}`),
  };
}

/**
 * Extract receipt text using OCR.space -> AWS Textract -> local Tesseract fallback.
 */
async function extractReceiptText(imageBuffer) {
  if (process.env.OCR_SPACE_API_KEY) {
    try {
      console.log('Processing image with OCR.space...');
      const result = await ocrSpaceService.extractTextFromImage(imageBuffer);
      return { text: result.text, s3Key: null };
    } catch (ocrSpaceErr) {
      console.warn('OCR.space failed, falling back:', ocrSpaceErr.message);
    }
  }

  try {
    console.log('Processing image with AWS Textract...');
    const textractResult = await textractService.extractTextFromImage(imageBuffer);
    return { text: textractResult.text, s3Key: textractResult.s3Key };
  } catch (awsErr) {
    console.warn('AWS Textract unavailable, falling back to Tesseract:', awsErr.message);
    const preprocessedBuffer = await sharp(imageBuffer)
      .rotate()
      .resize({ width: 1600, withoutEnlargement: false })
      .grayscale()
      .normalize()
      .sharpen()
      .toBuffer();
    const { data: { text } } = await Tesseract.recognize(preprocessedBuffer, 'eng');
    return { text, s3Key: null };
  }
}

/**
 * Parse extracted receipt text using AI model -> regex parser fallback.
 */
async function parseExtractedText(extractedText) {
  let parsedData;
  try {
    console.log('Parsing extracted text with AI...');
    parsedData = await mixtralService.parseReceiptData(extractedText);
    if (!parsedData.category || parsedData.category === 'null') {
      const description = parsedData.merchant || extractedText.substring(0, 100);
      parsedData.category = await mixtralService.categorizeExpense(description, parsedData.amount || '0');
    }
  } catch (aiErr) {
    console.warn('AI parser unavailable, falling back to regex parser:', aiErr.message);
    parsedData = parseReceiptFallback(extractedText);
  }

  return {
    ...parsedData,
    name: parsedData.name || parsedData.merchant || '',
    merchant: parsedData.merchant || parsedData.name || '',
    isExpense: Boolean(parsedData.isExpense),
    amount: parsedData.amount || '0',
    date: parsedData.date || '',
    time: parsedData.time || '',
    description: parsedData.description || '',
    category: parsedData.category || 'Other',
  };
}

// Enhanced OCR endpoint using OCR.space / AWS Textract / Tesseract + AI parsing
router.post("/advanced", ocrRateLimiter, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: "No image file provided"
      });
    }

    const { text: extractedText, s3Key } = await extractReceiptText(req.file.buffer);

    if (!extractedText || extractedText.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: "No text could be extracted from the image"
      });
    }

    const responseData = await parseExtractedText(extractedText);

    return res.json({
      success: true,
      data: responseData,
      rawText: extractedText,
      s3Key,
      processingTime: new Date().toISOString()
    });

  } catch (error) {
    console.error('Advanced OCR error:', error);
    return res.status(500).json({
      success: false,
      error: error.message,
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

/**
 * @swagger
 * /ocr/advanced-base64:
 *   post:
 *     summary: Extract and parse receipt data from base64 image using OCR + AI
 *     description: Send a base64 encoded image and get structured data extracted using OCR and AI parsing
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               imageBase64:
 *                 type: string
 *                 description: Base64 encoded image data
 *     responses:
 *       200:
 *         description: Successfully extracted and parsed receipt data
 *       400:
 *         description: Bad request - invalid base64 data
 *       500:
 *         description: Internal server error
 */

// Base64 version of the advanced OCR endpoint
router.post("/advanced-base64", ocrRateLimiter, async (req, res) => {
  try {
    const { imageBase64 } = req.body;
    
    if (!imageBase64) {
      return res.status(400).json({ 
        success: false, 
        error: "Base64 image data is required" 
      });
    }

    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    const imageBuffer = Buffer.from(base64Data, 'base64');

    const { text: extractedText, s3Key } = await extractReceiptText(imageBuffer);

    if (!extractedText || extractedText.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: "No text could be extracted from the image"
      });
    }

    const responseData = await parseExtractedText(extractedText);

    return res.json({
      success: true,
      data: responseData,
      rawText: extractedText,
      s3Key,
      processingTime: new Date().toISOString()
    });

  } catch (error) {
    console.error('Advanced OCR base64 error:', error);
    return res.status(500).json({
      success: false,
      error: error.message,
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Legacy OCR endpoint (keeping for backward compatibility)
// router.post("/ocr", async (req, res) => {
//   try {
//     const { imageBase64 } = req.body;
//     if (!imageBase64) {
//       return res.status(400).json({ error: "Image is required" });
//     }

//     const buffer = Buffer.from(
//       imageBase64.replace(/^data:image\/\w+;base64,/, ""),
//       "base64"
//     );

//     // 1. Get image metadata
//     const metadata = await sharp(buffer).metadata();
//     const height = metadata.height || 1200;
//     const width = metadata.width || 800;

//     // 2. Process top 25% region to extract amount
//     const croppedTop = await sharp(buffer)
//       .extract({
//         left: 0,
//         top: 0,
//         width: width,
//         height: Math.floor(height * 0.25),
//       })
//       .grayscale()
//       .normalize()
//       .resize(1200)
//       .modulate({ brightness: 1.1, contrast: 2.2 }) // contrast boost
//       .sharpen()
//       .toBuffer();

//     const {
//       data: { text: amountText }
//     } = await Tesseract.recognize(croppedTop, "eng", {
//       tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE,
//     });

//     const amountMatch = amountText.match(
//       /(?:₹|Rs\.?)?\s*(\d{1,3}(?:[,\s]?\d{3})*(?:[.,]\d{1,2})?)/i
//     );
//     const amount = amountMatch
//       ? amountMatch[1].replace(/[,\s]/g, "").replace(/,/, ".")
//       : null;

//     // 3. Process full image for other fields
//     const processedFull = await sharp(buffer)
//       .grayscale()
//       .normalize()
//       .gamma()
//       .threshold(100)
//       .resize(1000)
//       .toBuffer();

//     const {
//       data: { text }
//     } = await Tesseract.recognize(processedFull, "eng", {
//       tessedit_pageseg_mode: Tesseract.PSM.AUTO,
//     });

//     // 4. Extract fields
//     const nameMatch = text.match(/Paid to\s+([^\n\r]+)/i);
//     const name = nameMatch ? nameMatch[1].trim() : null;

//     const upiMatch = text.match(/(?:PhonePe|UPI ID)[\s•\-:]*([A-Za-z0-9@.\-_]+)/i);
//     const upiId = upiMatch ? upiMatch[1] : null;

//     const dateMatch = text.match(
//       /\d{1,2}\s+\w+\s+\d{4},\s+\d{1,2}:\d{2}\s?(?:am|pm)?/i
//     );
//     const date = dateMatch ? dateMatch[0] : null;

//     // 5. Return result
//     return res.json({ amount, name, date, upiId });

//   } catch (err) {
//     console.error("OCR error:", err);
//     return res.status(500).json({ error: "OCR failed", details: err.message });
//   }
// });

module.exports = router;
