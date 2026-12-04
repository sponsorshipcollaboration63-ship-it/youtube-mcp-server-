import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const app = express();
app.use(express.json());

const API_KEY = process.env.YOUTUBE_API_KEY;
const DEFAULT_HANDLE = process.env.YOUTUBE_HANDLE || "WeIsDocumantry";

function createMcpServer() {
  const server = new McpServer({
    name: "youtube-channel-mcp",
    version: "1.0.0"
  });

  server.tool(
    "get_channel_stats",
    "Get subscribers, total views, and video count of the YouTube channel",
    { handle: z.string().optional().describe("Channel handle without @") },
    async ({ handle }) => {
      const target = (handle || DEFAULT_HANDLE).replace(/^@/, "");
      const url = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&forHandle=${encodeURIComponent(target)}&key=${API_KEY}`;
      const res = await fetch(url);
      const data = await res.json();
      const item = data.items?.[0];

      if (!item) {
        return { content: [{ type: "text", text: "Channel not found." }] };
      }

      const info = {
        title: item.snippet.title,
        handle: `@${target}`,
        subscribers: item.statistics.subscriberCount,
        totalViews: item.statistics.viewCount,
        totalVideos: item.statistics.videoCount
      };

      return { content: [{ type: "text", text: JSON.stringify(info, null, 2) }] };
    }
  );

  server.tool(
    "get_latest_videos",
    "Fetch latest uploaded videos from the YouTube channel",
    {
      handle: z.string().optional().describe("Channel handle without @"),
      maxResults: z.number().min(1).max(10).optional().default(5)
    },
    async ({ handle, maxResults }) => {
      const target = (handle || DEFAULT_HANDLE).replace(/^@/, "");
      const chUrl = `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&forHandle=${encodeURIComponent(target)}&key=${API_KEY}`;
      const chRes = await fetch(chUrl);
      const chData = await chRes.json();
      const uploadsId = chData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;

      if (!uploadsId) {
        return { content: [{ type: "text", text: "Uploads playlist not found." }] };
      }

      const plUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${uploadsId}&maxResults=${maxResults}&key=${API_KEY}`;
      const plRes = await fetch(plUrl);
      const plData = await plRes.json();

      const videos = (plData.items || []).map((v) => ({
        title: v.snippet.title,
        publishedAt: v.snippet.publishedAt,
        videoUrl: `https://www.youtube.com/watch?v=${v.snippet.resourceId.videoId}`
      }));

      return { content: [{ type: "text", text: JSON.stringify(videos, null, 2) }] };
    }
  );

  return server;
}

app.post("/mcp", async (req, res) => {
  try {
    const server = createMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/", (_req, res) => {
  res.send("YouTube MCP Server is running.");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
