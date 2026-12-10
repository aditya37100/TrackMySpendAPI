const axios = require('axios');
require('dotenv').config();

class MixtralService {
  constructor() {
    this.apiKey = process.env.MIXTRAL_API_KEY;
    this.baseURL = process.env.MIXTRAL_BASE_URL || 'https://api.mistral.ai/v1';
    this.model = process.env.MIXTRAL_MODEL || 'mistral-small-latest';
    this.retryAttempts = 3;
    this.retryDelay = 2000; // 2 seconds
  }

  async delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async makeRequestWithRetry(requestFn, attempt = 1) {
    try {
      return await requestFn();
    } catch (error) {
      if (error.response?.status === 429 && attempt < this.retryAttempts) {
        console.log(`Rate limited (429). Retrying in ${this.retryDelay}ms... (Attempt ${attempt}/${this.retryAttempts})`);
        await this.delay(this.retryDelay * attempt); // Exponential backoff
        return this.makeRequestWithRetry(requestFn, attempt + 1);
      }
      throw error;
    }
  }

  // Helper function to determine if it's an expense
  determineIsExpense(extractedText) {
    const text = extractedText.toLowerCase();

    // Find the first occurrence of "from" and "to"
    const fromIndex = text.indexOf('from');
    const toIndex = text.indexOf('to');

    // If "from" appears first (or "to" doesn't exist), it's income (false)
    if (fromIndex !== -1 && (toIndex === -1 || fromIndex < toIndex)) {
      return false;
    }

    // If "to" appears first (or "from" doesn't exist), it's expense (true)
    if (toIndex !== -1 && (fromIndex === -1 || toIndex < fromIndex)) {
      return true;
    }

    // Default to true if neither is found
    return true;
  }

  // Helper function to extract name based on isExpense
  extractName(extractedText, isExpense) {
    const text = extractedText.toLowerCase();

    if (isExpense) {
      // Look for "paid to" or "to:" followed by name
      const paidToMatch = text.match(/(?:paid to|to:?)\s*([^\n\r]+)/i);
      if (paidToMatch) {
        return paidToMatch[1].trim();
      }

      // Look for "to" at the beginning followed by name
      const toMatch = text.match(/^to\s+([^\n\r]+)/i);
      if (toMatch) {
        return toMatch[1].trim();
      }
    } else {
      // Look for "from" followed by name
      const fromMatch = text.match(/(?:from|from:?)\s*([^\n\r]+)/i);
      if (fromMatch) {
        return fromMatch[1].trim();
      }
    }

    return null;
  }

  async parseReceiptData(extractedText) {
    try {
      if (!this.apiKey) {
        throw new Error('MIXTRAL_API_KEY is not configured');
      }

      const fallbackIsExpense = this.determineIsExpense(extractedText);
      const fallbackName = this.extractName(extractedText, fallbackIsExpense);

      const prompt = `
        Parse the following receipt/payment screenshot text and extract these fields:
        
        ${extractedText}
        
        Return ONLY a JSON object with this exact structure:
        {
          "amount": "numeric amount (main transaction amount, no currency symbol or commas)",
          "date": "transaction date in YYYY-MM-DD format",
          "time": "transaction time in HH:MM format (24-hour format)",
          "merchant": "recipient/sender name or store name",
          "isExpense": true,
          "category": "one of: Food & Dining, Transportation, Shopping, Entertainment, Healthcare, Utilities, Education, Travel, Salary, Other"
        }
        
        Rules:
        - "isExpense": true if money was debited/paid/sent; false if money was credited/received
        - "amount": numeric string only for the final TOTAL paid (e.g. "550" or "45.50"), NOT individual item prices. Note: OCR sometimes misreads "₹" as a leading "2" or "3" (e.g. "3649" for "₹649"); verify against item prices/totals if applicable.
        - "merchant": store/business name at the top of the receipt or the To/From party name
        - "date": YYYY-MM-DD format
        - "time": 24-hour HH:MM format
        - If any field is not found, use null
        - Return only the JSON object, no additional text
      `;

      const response = await this.makeRequestWithRetry(async () => {
        return axios.post(
          `${this.baseURL}/chat/completions`,
          {
            model: this.model,
            messages: [
              {
                role: 'system',
                content: 'You are a receipt parsing assistant. Extract only the specified fields and return valid JSON.'
              },
              {
                role: 'user',
                content: prompt
              }
            ],
            response_format: { type: 'json_object' },
            temperature: 0.1,
            max_tokens: 1200
          },
          {
            headers: {
              'Authorization': `Bearer ${this.apiKey}`,
              'Content-Type': 'application/json'
            }
          }
        );
      });

      const parsedResponse = response.data.choices[0].message.content || '';

      // Extract JSON from response
      const jsonMatch = parsedResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsedData = JSON.parse(jsonMatch[0]);
        const merchant = parsedData.merchant || fallbackName || '';
        const isExpense = typeof parsedData.isExpense === 'boolean' ? parsedData.isExpense : fallbackIsExpense;

        return {
          ...parsedData,
          isExpense,
          name: merchant,
          merchant,
          category: parsedData.category || 'Other',
        };
      }
      console.warn('Raw AI response (no JSON found):', parsedResponse);
      throw new Error('Could not parse JSON from Mistral response');
    } catch (error) {
      console.error('Mixtral parsing error:', error.message);
      throw error;
    }
  }

  async categorizeExpense(description, amount) {
    try {
      const prompt = `
        Categorize this expense based on the description and amount:
        Description: ${description}
        Amount: ${amount}
        
        Return only one of these categories:
        - food
        - transport
        - shopping
        - entertainment
        - healthcare
        - education
        - utilities
        - other
        
        Return only the category name, nothing else.
      `;

      const response = await this.makeRequestWithRetry(async () => {
        return axios.post(
          `${this.baseURL}/chat/completions`,
          {
            model: this.model,
            messages: [
              {
                role: 'system',
                content: 'You are an expense categorization assistant. Return only the category name.'
              },
              {
                role: 'user',
                content: prompt
              }
            ],
            temperature: 0.1,
            max_tokens: 50
          },
          {
            headers: {
              'Authorization': `Bearer ${this.apiKey}`,
              'Content-Type': 'application/json'
            }
          }
        );
      });

      return response.data.choices[0].message.content.trim().toLowerCase();

    } catch (error) {
      console.error('Mixtral categorization error:', error.message);
      return 'other'; // fallback category
    }
  }
}

module.exports = new MixtralService(); 