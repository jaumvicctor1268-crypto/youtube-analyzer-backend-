import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { google } from "googleapis";
import OpenAI from "openai";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 8000;

// YouTube client
const youtube = google.youtube({
  version: "v3",
  auth: process.env.YOUTUBE_API_KEY
});

// OpenAI client
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

async function getGrowingChannels(query) {
  const searchRes = await youtube.search.list({
    q: query,
    part: "snippet",
    type: "video",
    order: "viewCount",
    maxResults: 20
  });

  const channelIds = [...new Set(searchRes.data.items.map(i => i.snippet.channelId))];

  const channelsRes = await youtube.channels.list({
    part: "snippet,statistics",
    id: channelIds.join(",")
  });

  const channels = [];

  for (const ch of channelsRes.data.items) {
    const videosRes = await youtube.search.list({
      channelId: ch.id,
      part: "snippet",
      order: "date",
      maxResults: 5
    });

    const videos = videosRes.data.items.map(v => ({
      title: v.snippet.title,
      published: v.snippet.publishedAt,
      url: `https://youtube.com/watch?v=${v.id.videoId}`
    }));

    channels.push({
      name: ch.snippet.title,
      url: `https://youtube.com/channel/${ch.id}`,
      subscribers: ch.statistics.subscriberCount,
      videos
    });
  }

  return channels;
}

async function analyzeWithChatGPT(channels) {
  const prompt = `Você é um especialista em crescimento de canais no YouTube.
Responda SOMENTE JSON válido.

Dados:
${JSON.stringify(channels, null, 2)}`;

  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: prompt }],
    temperature: 0.4
  });

  return JSON.parse(completion.choices[0].message.content);
}

app.get("/analyze", async (req, res) => {
  try {
    const query = req.query.q;
    if (!query) {
      return res.status(400).json({ error: "Parâmetro q é obrigatório" });
    }

    const channels = await getGrowingChannels(query);
    const analysis = await analyzeWithChatGPT(channels);

    res.json({ channels, analysis });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erro interno no servidor" });
  }
});

app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});