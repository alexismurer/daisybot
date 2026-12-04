# Daisy — AI Companion for Discord

[![ci](https://github.com/alexismurer/daisybot/actions/workflows/ci.yml/badge.svg)](https://github.com/alexismurer/daisybot/actions/workflows/ci.yml)

**Always listening. Always remembering. Always yours.**

Daisy is a conversational Discord bot built on LangChain + LangGraph. @mention it and it replies in context, remembers what you tell it across sessions, takes on the persona you configure and can generate images on request.

**[Meet Daisy and add it to your server →](https://daisybot.vercel.app)**

| Natural chat | Slash commands | Custom persona |
| --- | --- | --- |
| ![Chat](docs/screenshots/chat.png) | ![Commands](docs/screenshots/commands.png) | ![Persona](docs/screenshots/persona.png) |

> 🌼 Daisy's landing page has its own repo: **[alexismurer/daisybot-website](https://github.com/alexismurer/daisybot-website)**.
>
> [![Daisy website](docs/screenshots/website.jpg)](https://daisybot.vercel.app)

## Features

- **Two-layer memory**: recent conversation per channel, plus long-term facts about each user stored in Supabase and extracted automatically
- **Personas**: a 6-step `/persona setup` wizard sets gender, speaking style, relationship, appearance, age and custom instructions
- **Image generation**: asks for a picture become an image via Pollinations AI (Flux), using the persona's appearance
- **Slash commands**: `/memory`, `/forget`, `/clear` and `/persona view | edit | reset`, all ephemeral
- **Provider-agnostic**: runs on Groq with `qwen/qwen3.8-27b` by default; Google, OpenAI and Anthropic work with one env var
- **Degrades gracefully**: if Supabase is down, Daisy still answers, just without memory

Persona setup and image generation only work in age-restricted (NSFW) channels or DMs.

## How it works

Each @mention runs a three-step LangGraph graph:

```mermaid
flowchart LR
    M["@mention"] --> L[loadMemory]
    L --> C[callLLM]
    C --> S[saveMemory]
    S --> R["Discord reply<br/>+ optional image"]
    H[(conversation_history)] -. "last 20 messages<br/>for this user + channel" .-> L
    F[(user_memory)] -. known facts .-> L
    P[(user_persona)] -. persona .-> L
    S -. append exchange .-> H
    S -. "new facts<br/>(2nd LLM call)" .-> F
    C -. image intent .-> I[Pollinations / Flux]
```

### Two-layer memory

1. **Conversation window (per user, per channel).** Every exchange is appended to `conversation_history`. Before each reply Daisy loads the last 20 messages for that user in that channel, so a chat in one channel doesn't leak into another.
2. **Long-term facts (per user, across channels).** After replying, a second LLM call reads the last few messages plus the facts already known, and returns only the new ones as JSON (`{"newFacts": [...]}`). They are merged into one JSONB list in `user_memory` and added to the system prompt next time, in any channel.

Users stay in control: `/memory` shows what Daisy knows, `/forget` wipes facts, history and persona, `/clear` resets the current channel. Every database call is wrapped, so a Supabase outage costs memory but never the reply. The schema is in `src/db/schema.sql`.

## Tech stack

TypeScript · discord.js v14 · LangChain + LangGraph · Groq (Qwen) · Supabase · Vitest · Docker · GitHub Actions · Railway

## Getting started

```bash
npm install --legacy-peer-deps
cp .env.example .env   # then fill in your keys
npm run register       # register slash commands
npm run dev
```

Run `src/db/schema.sql` in the Supabase SQL editor first. Your Discord bot needs the **Message Content** intent, plus the `bot` and `applications.commands` scopes.

| Variable | Purpose |
| --- | --- |
| `DISCORD_TOKEN` / `DISCORD_CLIENT_ID` | Bot token and application ID |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | Supabase project for memory and personas |
| `MODEL_PROVIDER` / `MODEL_NAME` | Defaults to `groq` / `qwen/qwen3.8-27b` |
| `GROQ_API_KEY` | Or `GOOGLE_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` for other providers |
| `POLLINATIONS_API_KEY` | Optional, enables image generation |

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run the bot locally |
| `npm run build` / `npm start` | Compile and run the production build |
| `npm run register` | Register slash commands with Discord |
| `npm test` | Run the test suite (119 tests; Discord, Supabase and the LLM are mocked) |

CI (GitHub Actions) typechecks, runs the tests and builds the Docker image on every push. The bot is deployed on Railway from the same `Dockerfile`; every push to `main` redeploys.
