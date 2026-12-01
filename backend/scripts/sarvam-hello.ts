/** Minimal Sarvam check: one chat completion. Run: npx tsx scripts/sarvam-hello.ts */
import 'dotenv/config';
import { SarvamAIClient } from 'sarvamai';

const client = new SarvamAIClient({ apiSubscriptionKey: process.env.SARVAM_API_KEY });

async function main() {
  const response = await client.chat.completions({
    model: 'sarvam-105b',
    messages: [{ role: 'user', content: 'In one sentence, who is an ASHA worker in India?' }],
  });
  console.log(response.choices[0].message.content);
}

main();
