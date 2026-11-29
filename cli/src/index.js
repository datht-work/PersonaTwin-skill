const fs = require('fs');
const path = require('path');

const BUNDLE_MAP = [
  { id: 'saas-b2b', file: 'knowledge/bundles/saas-b2b.md', keywords: ['saas', 'b2b', 'enterprise', 'cfo', 'crm'] },
  { id: 'fnb', file: 'knowledge/bundles/fnb.md', keywords: ['fnb', 'f&b', 'restaurant', 'cafe', 'coffee', 'food', 'retail', 'hospitality', 'shop'] },
  { id: 'fintech', file: 'knowledge/bundles/fintech.md', keywords: ['fintech', 'bank', 'banking', 'crypto', 'insurtech', 'payment', 'finance'] }
];

function printHelp() {
  console.log("PersonaTwin CLI v4.0.0 — Synthetic User Testing based on The Mom Test");
  console.log("\nUsage:");
  console.log("  personatwin <command> [input] [--persona <persona>] [--bundle <bundle-id>]");
  console.log("  personatwin --help | --version");
  console.log("\nExamples:");
  console.log("  personatwin @momtest 'I want to build a QR loyalty app' --persona 'F&B Cafe Owner'");
  console.log("  personatwin @interview-plan --persona 'SaaS B2B CFO'");
  console.log("  personatwin @buying-committee 'Enterprise AI security tool at $50k/yr' --bundle saas-b2b");
}

function loadKnowledgeBundle(rootDir, persona, explicitBundle) {
  const target = (explicitBundle || persona || '').toLowerCase();
  if (!target) return null;

  for (const bundle of BUNDLE_MAP) {
    if (explicitBundle && bundle.id === explicitBundle.toLowerCase()) {
      const bundlePath = path.join(rootDir, bundle.file);
      if (fs.existsSync(bundlePath)) {
        return { id: bundle.id, content: fs.readFileSync(bundlePath, 'utf8') };
      }
    }
    if (!explicitBundle && bundle.keywords.some((kw) => target.includes(kw))) {
      const bundlePath = path.join(rootDir, bundle.file);
      if (fs.existsSync(bundlePath)) {
        return { id: bundle.id, content: fs.readFileSync(bundlePath, 'utf8') };
      }
    }
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(args.length === 0 ? 1 : 0);
  }

  if (args.includes('--version') || args.includes('-v')) {
    console.log("4.0.0");
    process.exit(0);
  }

  let persona = "Default";
  let explicitBundle = null;
  const positional = [];

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--persona' && i + 1 < args.length) {
      persona = args[++i];
    } else if (args[i] === '--bundle' && i + 1 < args.length) {
      explicitBundle = args[++i];
    } else {
      positional.push(args[i]);
    }
  }

  if (positional.length === 0) {
    printHelp();
    process.exit(1);
  }

  const command = positional[0];
  const input = positional.slice(1).join(' ') || "(No additional input provided)";

  const provider = (process.env.PROVIDER || 'openai').toLowerCase();
  if (provider !== 'openai' && provider !== 'anthropic') {
    console.error(`Error: Unsupported provider '${provider}'. Supported providers: 'openai', 'anthropic'.`);
    process.exit(1);
  }

  const apiKey = provider === 'openai' ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    console.error(`Error: API Key for provider '${provider}' is missing. Please set OPENAI_API_KEY or ANTHROPIC_API_KEY.`);
    process.exit(1);
  }

  const rootDir = path.join(__dirname, '../..');
  const skillPath = path.join(rootDir, 'SKILL.md');
  let systemPrompt = "You are PersonaTwin. Be a ruthless product reviewer using The Mom Test.";
  try {
    systemPrompt = fs.readFileSync(skillPath, 'utf8');
  } catch (err) {
    console.warn("Warning: Could not read SKILL.md. Using default prompt.");
  }

  const matchedBundle = loadKnowledgeBundle(rootDir, persona, explicitBundle);
  if (matchedBundle) {
    systemPrompt += `\n\n---\n\n### Dynamic Vertical Bundle (${matchedBundle.id})\n\n${matchedBundle.content}`;
  }

  const prompt = `Command: ${command}\nInput: ${input}\nPersona: ${persona}\n\nPlease execute the command based on your instructions.`;

  console.log(`🤖 Running ${command} against persona: ${persona}${matchedBundle ? ` [bundle: ${matchedBundle.id}]` : ''}...\n`);

  try {
    if (provider === 'openai') {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: prompt }
          ],
          temperature: 0.7
        })
      });

      const data = await response.json();
      if (!response.ok || data.error) {
        console.error("OpenAI API Error:", data.error?.message || response.statusText);
        process.exit(1);
      } else if (data.choices && data.choices[0]?.message?.content) {
        console.log(data.choices[0].message.content);
      } else {
        console.error("OpenAI API Error: Unexpected response structure.");
        process.exit(1);
      }

    } else if (provider === 'anthropic') {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-20241022",
          max_tokens: 2000,
          system: systemPrompt,
          messages: [
            { role: "user", content: prompt }
          ],
          temperature: 0.7
        })
      });

      const data = await response.json();
      if (!response.ok || data.error) {
        console.error("Anthropic API Error:", data.error?.message || response.statusText);
        process.exit(1);
      } else if (data.content && data.content[0]?.text) {
        console.log(data.content[0].text);
      } else {
        console.error("Anthropic API Error: Unexpected response structure.");
        process.exit(1);
      }
    }
  } catch (error) {
    console.error("Error calling LLM:", error.message);
    process.exit(1);
  }
}

main();
