import "dotenv/config";
import express, { Express, Request, Response } from "express";
import cors from "cors";
import OpenAI from "openai";
import { prisma } from "./lib/prisma";

const app: Express = express();
const port = process.env.PORT;

app.use(cors());
app.use(express.json());

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

const SYSTEM_PROMPT = `
You are a helpful support agent for 'Spur Store'.
- We sell premium coffee beans.
- We ship to US, UK, and India.
- Returns are accepted within 30 days.
- Be concise and friendly.
`;

app.post("/chat/message", async (req: Request, res: Response) => {
  const { message, sessionId } = req.body;

  if (!message || !sessionId) {
    return res.status(400).json({ error: "Missing message or sessionId" });
  }
  let session = await prisma.session.findUnique({ where: { id: sessionId } });
  if (!session) {
    session = await prisma.session.create({ data: { id: sessionId } });
  }
  await prisma.message.create({
    data: {
      content: message,
      role: "user",
      sessionId: sessionId,
    },
  });

  const history = await prisma.message.findMany({
    where: { sessionId: sessionId },
    orderBy: { createdAt: "asc" },
    take: 10,
  });
  let aiResponseText = "";

  if (openai) {
    const completion = await openai.chat.completions.create({
      model: "gpt-3.5-turbo",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...history.map((msg) => ({
          role: msg.role as "user" | "assistant",
          content: msg.content,
        })),
      ],
    });
    aiResponseText = completion.choices[0].message.content || "I'm not sure.";
  } else {
    aiResponseText =
      "This is a mock response. (Add OPENAI_API_KEY to .env to fix)";
  }

  await prisma.message.create({
    data: {
      content: aiResponseText,
      role: "assistant",
      sessionId: sessionId,
    },
  });

  res.json({ reply: aiResponseText, sessionId });
});

app.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});
