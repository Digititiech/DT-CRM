-- Where an outgoing message came from when no employee sent it: phone, automation, campaign, api, finance.
ALTER TABLE message ADD COLUMN IF NOT EXISTS origin text;
