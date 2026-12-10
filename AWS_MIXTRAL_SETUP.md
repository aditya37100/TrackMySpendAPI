# Receipt OCR and AI Parsing Setup

This guide explains how receipt scanning works in `TrackMySpendAPI` (`POST /ocr/advanced` and `POST /ocr/advanced-base64`) and how to configure the OCR and AI providers.

## How the Pipeline Works

1. **Text Extraction (`extractReceiptText` in `routes/ocrroutes.js`):**
   - **Primary: OCR.space (`OCREngine=2`)** via `utils/ocrSpaceService.js` when `OCR_SPACE_API_KEY` is set. Images are auto-oriented and compressed with `sharp` so uploads stay under OCR.space's 1 MB free-tier limit.
   - **Optional: AWS Textract + S3** via `utils/textractService.js` when `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` are configured.
   - **Fallback: Local Tesseract (`tesseract.js`) + `sharp`** when neither cloud OCR provider is configured or available.

2. **Structured Field Parsing (`parseExtractedText` in `routes/ocrroutes.js`):**
   - **Primary: OpenAI-compatible AI model** via `utils/mixtralService.js` (supports Groq, Mistral, or any OpenAI-compatible `/chat/completions` endpoint) using `response_format: { type: 'json_object' }`. Extracts `amount`, `date`, `time`, `merchant`, `isExpense`, and `category` in a single request.
   - **Fallback: Regex + Category Inference (`parseReceiptFallback`)** when AI keys are absent or unavailable.

## Option A: Free Cloud Setup (OCR.space + Groq, No Card Required)

1. **OCR.space API Key:**
   - Sign up at https://ocr.space/ocrapi to get a free API key (25,000 requests/month).
   - Set `OCR_SPACE_API_KEY` and `OCR_SPACE_ENGINE=2` (`2` works best for receipts, numbers, rupee symbols, and tilted text).

2. **Groq API Key:**
   - Create a key at https://console.groq.com/.
   - Set:
     ```env
     MIXTRAL_BASE_URL=https://api.groq.com/openai/v1
     MIXTRAL_API_KEY=your_groq_api_key
     MIXTRAL_MODEL=openai/gpt-oss-20b
     ```

## Option B: AWS Textract + Mistral AI Setup

If you prefer AWS Textract + S3 instead of OCR.space:

1. **AWS IAM User:** Create a user with programmatic access and attach `AmazonTextractFullAccess` and `AmazonS3FullAccess`.
2. **S3 Bucket:** Create a private bucket (ACLs disabled, Block Public Access enabled). Note the bucket name and region.
3. **Mistral Key:** Create an API key at https://console.mistral.ai/ (requires an active API plan/billing on Mistral).
4. **Environment Variables:**
   ```env
   AWS_ACCESS_KEY_ID=your_aws_access_key_id
   AWS_SECRET_ACCESS_KEY=your_aws_secret_access_key
   AWS_REGION=us-east-1
   S3_BUCKET_NAME=trackmyspend-receipts

   MIXTRAL_BASE_URL=https://api.mistral.ai/v1
   MIXTRAL_API_KEY=your_mistral_api_key
   MIXTRAL_MODEL=mistral-small-latest
   ```

## Testing the Endpoints

All `/ocr/*` endpoints require a JWT token from `POST /user/signin`:

```bash
# Multipart file upload
curl -X POST https://trackmyspendapi-tl4h.onrender.com/ocr/advanced \
  -H "Authorization: Bearer <your_jwt_token>" \
  -F "image=@/path/to/receipt.jpg"

# Base64 JSON upload
curl -X POST https://trackmyspendapi-tl4h.onrender.com/ocr/advanced-base64 \
  -H "Authorization: Bearer <your_jwt_token>" \
  -H "Content-Type: application/json" \
  -d '{"imageBase64":"<base64_encoded_image>"}'
```

### Sample Response

```json
{
  "success": true,
  "data": {
    "amount": "550",
    "date": "2026-12-08",
    "time": "19:18",
    "merchant": "Starbucks Coffee",
    "name": "Starbucks Coffee",
    "isExpense": true,
    "category": "Food & Dining",
    "description": ""
  },
  "rawText": "Extracted text from image...",
  "s3Key": null,
  "processingTime": "2026-12-09T12:00:00.000Z"
}
```
