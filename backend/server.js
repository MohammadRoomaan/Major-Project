require("dotenv").config();
const express = require("express");
const cors = require("cors");
// const { GoogleGenerativeAI } = require("@google/generative-ai");
const Groq = require("groq-sdk");
const path = require("path");
const fs = require("fs");
const { v4: uuidv4 } = require("uuid");
const { spawn } = require("child_process");
const generateVisualizationScript = require("./renderers/visualizationRenderer");
const generateStackScript = require("./renderers/stackRenderer");

const app = express();
const port = process.env.PORT || 5000;

// Initialize Gemini
// const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

// Serve static video files
app.use("/videos", express.static(path.join(__dirname, "videos")));
app.use(cors());
app.use(express.json());

const rendersDir = path.join(__dirname, "renders");
const videosDir = path.join(__dirname, "videos");
const audioDir = path.join(__dirname, "audio");
fs.mkdirSync(rendersDir, { recursive: true });
fs.mkdirSync(videosDir, { recursive: true });
fs.mkdirSync(audioDir, { recursive: true });

// Function to recursively delete directory
function deleteDirectory(dirPath) {
  try {
    if (fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
      console.log(`Successfully deleted directory: ${dirPath}`);
    }
  } catch (error) {
    console.error(`Error deleting directory ${dirPath}:`, error);
  }
}

// Function to find video file recursively
function findVideoFile(dir, baseName = "") {
  try {
    if (!fs.existsSync(dir)) return null;

    const items = fs.readdirSync(dir, { withFileTypes: true });

    // First, look for .mp4 files in current directory
    for (const item of items) {
      if (item.isFile() && item.name.endsWith(".mp4")) {
        return path.join(dir, item.name);
      }
    }

    // Then, recursively search subdirectories
    for (const item of items) {
      if (item.isDirectory()) {
        const result = findVideoFile(path.join(dir, item.name), baseName);
        if (result) return result;
      }
    }

    return null;
  } catch (error) {
    console.error("Error finding video file:", error);
    return null;
  }
}

// Function to clean JSON response
function cleanJsonResponse(text) {
  text = text.replace(/```json\n?/g, "");
  text = text.replace(/```\n?/g, "");
  text = text.trim();
  return text;
}

// Function to clean Python code response
function cleanPythonResponse(text) {
  text = text.replace(/```python\n?/g, "");
  text = text.replace(/```\n?/g, "");
  text = text.trim();
  return text;
}

// Function to generate text-to-speech audio
async function generateAudio(narrationSteps, audioId) {
  try {
    const audioFilePath = path.join(audioDir, `${audioId}.wav`);
    const fullNarration = narrationSteps.join(". ");

    console.log(
      "Generating audio for narration:",
      fullNarration.substring(0, 100) + "...",
    );

    // Using pyttsx3 for text-to-speech (you'll need to install it: pip install pyttsx3)
    const pythonScript = `
import pyttsx3
import sys

def generate_speech(text, output_path):
    engine = pyttsx3.init()

    # Set properties
    engine.setProperty('rate', 150)  # Speed of speech
    engine.setProperty('volume', 0.8)  # Volume level (0.0 to 1.0)

    # Get available voices
    voices = engine.getProperty('voices')
    if len(voices) > 1:
        engine.setProperty('voice', voices[1].id)  # Use female voice if available

    # Save to file
    engine.save_to_file(text, output_path)
    engine.runAndWait()
    print(f"Audio saved to: {output_path}")

if __name__ == "__main__":
    text = """${fullNarration.replace(/"/g, '\\"')}"""
    output_path = "${audioFilePath.replace(/\\/g, "\\\\")}"
    generate_speech(text, output_path)
`;

    const scriptPath = path.join(audioDir, `${audioId}_script.py`);
    fs.writeFileSync(scriptPath, pythonScript);

    return new Promise((resolve, reject) => {
      const pythonProcess = spawn("python", [scriptPath], {
        stdio: ["pipe", "pipe", "pipe"],
      });

      let output = "";
      let errorOutput = "";

      pythonProcess.stdout.on("data", (data) => {
        output += data.toString();
      });

      pythonProcess.stderr.on("data", (data) => {
        errorOutput += data.toString();
      });

      pythonProcess.on("close", (code) => {
        // Clean up the script file
        try {
          fs.unlinkSync(scriptPath);
        } catch (err) {
          console.error("Error cleaning up script file:", err);
        }

        if (code === 0 && fs.existsSync(audioFilePath)) {
          console.log("Audio generated successfully");
          resolve(audioFilePath);
        } else {
          console.error("Audio generation failed:", errorOutput);
          reject(new Error(`Audio generation failed: ${errorOutput}`));
        }
      });

      pythonProcess.on("error", (error) => {
        reject(new Error(`Failed to start audio generation: ${error.message}`));
      });
    });
  } catch (error) {
    console.error("Error in generateAudio:", error);
    throw error;
  }
}

// Function to combine video and audio using FFmpeg
async function getMediaDuration(filePath) {
  return new Promise((resolve, reject) => {
    const ffprobe = spawn("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ]);

    let output = "";
    let errorOutput = "";

    ffprobe.stdout.on("data", (data) => {
      output += data.toString();
    });

    ffprobe.stderr.on("data", (data) => {
      errorOutput += data.toString();
    });

    ffprobe.on("close", (code) => {
      if (code === 0) {
        resolve(parseFloat(output.trim()));
      } else {
        reject(new Error(`ffprobe failed: ${errorOutput}`));
      }
    });

    ffprobe.on("error", (error) => {
      reject(new Error(`Failed to start ffprobe: ${error.message}`));
    });
  });
}

async function combineVideoAndAudio(videoPath, audioPath, outputPath) {
  const videoDuration = await getMediaDuration(videoPath);
  const audioDuration = await getMediaDuration(audioPath);

  const extraDuration = Math.max(0, audioDuration - videoDuration + 0.5);

  return new Promise((resolve, reject) => {
    const ffmpeg = spawn("ffmpeg", [
      "-i",
      videoPath,
      "-i",
      audioPath,
      "-filter_complex",
      `[0:v]tpad=stop_mode=clone:stop_duration=${extraDuration}[v]`,
      "-map",
      "[v]",
      "-map",
      "1:a",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      "-y",
      outputPath,
    ]);

    let errorOutput = "";

    ffmpeg.stderr.on("data", (data) => {
      errorOutput += data.toString();
    });

    ffmpeg.on("close", (code) => {
      if (code === 0) {
        console.log("Video and audio combined successfully");
        resolve(outputPath);
      } else {
        console.error("FFmpeg failed:", errorOutput);
        reject(new Error(`FFmpeg failed with code ${code}: ${errorOutput}`));
      }
    });

    ffmpeg.on("error", (error) => {
      reject(new Error(`Failed to start FFmpeg: ${error.message}`));
    });
  });
}

// Function to generate approaches using Gemini

// SINGLE Gemini call to generate full DSA plan
async function generateDSAPlan(question) {
  const prompt = `
You are a DSA expert and structured execution planner.

Return ONLY valid JSON with this structure:

{
  "approaches": [
    {
      "title": string,
      "timeComplexity": string,
      "spaceComplexity": string,
      "description": string,
      "code": {
        "javaCode": string,
        "pythonCode": string,
        "cppCode": string,
        "jsCode": string
      },
      "concepts": string[]
    }
  ],
  "animation": {
"type": "array_iteration" | "two_pointer" | "linked_list" | "binary_search" | "tree_traversal" | "stack" | "queue" | "graph_traversal" | "dynamic_programming",    "exampleInput": any,
    "executionSteps": [
      {
        "step": number,
        "action": string,
        "details": object
      }
    ]
  },
  "narrationSteps": string[]
}

Rules:
-Do not include explanations or markdown. Output must be pure JSON.
- Return ONLY JSON
- No markdown
- executionSteps must describe algorithm operations clearly
- Do NOT include any animation or Manim code
- narrationSteps must align with executionSteps
- Choose the animation type that best matches the data structure or algorithm.
- For stack problems, use "type": "stack".
- For queue problems, use "type": "queue".
- For dynamic programming problems, prefer "type": "dynamic_programming".
- executionSteps.details must contain structure-specific state when possible.
- For stack problems, include keys like:
  - "stack": current stack contents as an array
  - "currentChar" or "char": current symbol being processed
  - "index": current position
  - "result": final result when available

Problem:
${question}
`;
  const response = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    messages: [
      {
        role: "user",
        content: prompt,
      },
    ],
    temperature: 0.2,
  });

  const text = response.choices[0].message.content;

  console.log("RAW LLM OUTPUT:", text);
  return JSON.parse(cleanJsonResponse(text));
}

function generateApproaches(question) {
  const q = question.toLowerCase();

  let category = "General DSA Problem";

  if (q.includes("array")) category = "Array Problem";
  else if (q.includes("tree")) category = "Tree Problem";
  else if (q.includes("graph")) category = "Graph Problem";
  else if (q.includes("dp") || q.includes("dynamic"))
    category = "Dynamic Programming Problem";
  else if (q.includes("stack")) category = "Stack Problem";
  else if (q.includes("queue")) category = "Queue Problem";
  else if (q.includes("linked")) category = "Linked List Problem";

  return [
    {
      title: "Brute Force Approach",
      timeComplexity: "O(n²)",
      spaceComplexity: "O(1)",
      description: `A general brute force strategy commonly used to solve ${category.toLowerCase()}.`,
      code: {
        javaCode: "// Java brute force solution template",
        pythonCode: "# Python brute force solution template",
        cppCode: "// C++ brute force solution template",
        jsCode: "// JavaScript brute force solution template",
      },
      pros: ["Simple to understand", "Works for all inputs"],
      cons: ["Not optimal for large inputs"],
      concepts: [category, "Brute Force"],
    },
  ];
}

function getFallbackManimScript() {
  return `
from manim import *

class FallbackScene(Scene):
    def construct(self):
        title = Text("DSA Explanation", font_size=48)
        subtitle = Text(
            "Animation could not be generated\\nShowing fallback visualization",
            font_size=28
        ).next_to(title, DOWN)

        box = Rectangle(width=6, height=3)
        box.next_to(subtitle, DOWN, buff=0.5)

        self.play(Write(title))
        self.wait(1)
        self.play(Write(subtitle))
        self.wait(1)
        self.play(Create(box))
        self.wait(3)
`;
}

function normalizeAnimationPlan(animation) {
  if (!animation || !Array.isArray(animation.executionSteps)) {
    return animation;
  }

  const normalized = {
    ...animation,
    executionSteps: animation.executionSteps.map((step, index) => ({
      step: typeof step?.step === "number" ? step.step : index + 1,
      action: step?.action || `Process step ${index + 1}`,
      details:
        step?.details && typeof step.details === "object" ? step.details : {},
    })),
  };

  const exampleInput = normalized.exampleInput;

  if (typeof exampleInput === "string") {
    const maxIndex = Math.max(0, exampleInput.length - 1);

    normalized.executionSteps = normalized.executionSteps.map((step) => {
      const details = { ...step.details };
      for (const key of ["left", "right", "i", "j", "index", "idx", "mid"]) {
        if (typeof details[key] === "number") {
          details[key] = Math.max(0, Math.min(details[key], maxIndex));
        }
      }
      return { ...step, details };
    });
  }

  if (Array.isArray(exampleInput)) {
    const maxIndex = Math.max(0, exampleInput.length - 1);

    normalized.executionSteps = normalized.executionSteps.map((step) => {
      const details = { ...step.details };
      for (const key of [
        "left",
        "right",
        "i",
        "j",
        "index",
        "idx",
        "mid",
        "windowStart",
        "windowEnd",
        "currentIndex",
      ]) {
        if (typeof details[key] === "number") {
          details[key] = Math.max(0, Math.min(details[key], maxIndex));
        }
      }
      return { ...step, details };
    });
  }

  return normalized;
}

function generateScriptByType(animation, narrationSteps = []) {
  if (!animation) {
    return getFallbackManimScript();
  }

  switch (animation.type) {
    case "stack":
      return generateStackScript(animation, narrationSteps);

    default:
      return generateVisualizationScript(animation, narrationSteps);
  }
}

app.post("/api/analyze", async (req, res) => {
  try {
    const { question } = req.body;
    if (!question) {
      return res.status(400).json({ error: "Question is required" });
    }

    const plan = await generateDSAPlan(question);

    res.json({
      question,
      title: "Problem Analysis",
      approaches: plan.approaches.map((a) => ({
        ...a,
        animation: plan.animation,
      })),
      narrationSteps: plan.narrationSteps,
    });
  } catch (error) {
    console.error("AI generation failed:", error);
    res.status(500).json({ error: "AI generation failed" });
  }
});

// Enhanced route to get animation URL with audio
app.post("/api/getAnimation", async (req, res) => {
  let renderDir = null;
  let audioFilePath = null;

  try {
    const { approach, narrationSteps, animationType } = req.body;
    const steps = narrationSteps;

    console.log("Narration received:", steps);

    if (!approach) {
      return res.status(400).json({ error: "Approach details are required" });
    }

    console.log("---------------------");
    console.log("Generating animation with audio for:", approach.title);

    const animationData = normalizeAnimationPlan(approach.animation);
    let scriptId = uuidv4();
    let scriptContent = generateScriptByType(animationData, steps || []);
    const renderId = scriptId;
    renderDir = path.join(rendersDir, renderId);
    fs.mkdirSync(renderDir, { recursive: true });

    const scriptPath = path.join(renderDir, "animation.py");
    fs.writeFileSync(scriptPath, scriptContent);

    // 3️⃣ Generate audio
    audioFilePath = await generateAudio(steps, renderId);
    console.log("Audio generated:", audioFilePath);

    // 4️⃣ Run Manim
    const manim = spawn(
      "python",
      [
        "-m",
        "manim",
        "animation.py",
        "AlgorithmScene",
        "-ql",
        "--disable_caching",
      ],
      { cwd: renderDir, stdio: ["pipe", "pipe", "pipe"] },
    );

    let stdout = "";
    let stderr = "";

    manim.stdout.on("data", (data) => {
      stdout += data.toString();
    });

    manim.stderr.on("data", (data) => {
      stderr += data.toString();
    });

    manim.on("close", async (code) => {
      if (code !== 0) {
        console.error("MANIM STDOUT:\n", stdout);
        console.error("MANIM STDERR:\n", stderr);

        deleteDirectory(renderDir);
        return res.status(500).json({
          error: "Manim failed",
          details: stderr,
        });
      }

      // 5️⃣ Locate video
      const videoPath = findVideoFile(renderDir);
      if (!videoPath) {
        deleteDirectory(renderDir);
        return res.status(500).json({ error: "Video not generated" });
      }

      const publicDir = path.join(videosDir, renderId);
      fs.mkdirSync(publicDir, { recursive: true });

      const baseName = path.basename(videoPath).replace(".mp4", "");
      const finalVideoPath = path.join(publicDir, `${baseName}_with_audio.mp4`);

      // 6️⃣ MERGE AUDIO + VIDEO (CRITICAL FIX)
      await combineVideoAndAudio(videoPath, audioFilePath, finalVideoPath);

      // 7️⃣ Cleanup
      deleteDirectory(renderDir);
      // if (fs.existsSync(audioFilePath)) fs.unlinkSync(audioFilePath);

      console.log("Final video ready:", finalVideoPath);

      // 8️⃣ Return correct URL
      return res.json({
        videoUrl: `/videos/${renderId}/${baseName}_with_audio.mp4`,
      });
    });

    manim.on("error", (err) => {
      deleteDirectory(renderDir);
      return res.status(500).json({ error: err.message });
    });
  } catch (err) {
    if (renderDir) deleteDirectory(renderDir);
    if (audioFilePath && fs.existsSync(audioFilePath))
      fs.unlinkSync(audioFilePath);

    console.error(err);
    res.status(500).json({ error: "Animation generation failed" });
  }
});

// Optional: Add a cleanup endpoint to manually clean old videos if needed
app.delete("/api/cleanup/:videoId", (req, res) => {
  try {
    const { videoId } = req.params;
    const videoDir = path.join(videosDir, videoId);

    if (fs.existsSync(videoDir)) {
      deleteDirectory(videoDir);
      res.json({ message: `Video ${videoId} deleted successfully` });
    } else {
      res.status(404).json({ error: "Video not found" });
    }
  } catch (error) {
    console.error("Error cleaning up video:", error);
    res.status(500).json({ error: "Failed to cleanup video" });
  }
});

// Optional: Add a cleanup endpoint to clean all old videos
app.delete("/api/cleanup-all", (req, res) => {
  try {
    const videoDirectories = fs
      .readdirSync(videosDir, { withFileTypes: true })
      .filter((dirent) => dirent.isDirectory())
      .map((dirent) => dirent.name);

    let deletedCount = 0;
    videoDirectories.forEach((dirName) => {
      const dirPath = path.join(videosDir, dirName);
      deleteDirectory(dirPath);
      deletedCount++;
    });

    res.json({ message: `Cleaned up ${deletedCount} video directories` });
  } catch (error) {
    console.error("Error in cleanup-all:", error);
    res.status(500).json({ error: "Failed to cleanup videos" });
  }
});

app.listen(port, () => {
  console.log(`Server is running on port ${port}`);
});
