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
const generateQueueScript = require("./renderers/queueRenderer");
const generateLinkedListScript = require("./renderers/linkedListRenderer");
const generateTreeScript = require("./renderers/treeRenderer");
const generateGraphScript = require("./renderers/graphRenderer");
const generateDPScript = require("./renderers/dpRenderer");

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

Return ONLY valid JSON with this exact structure:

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
    "type": "array_iteration" | "two_pointer" | "linked_list" | "binary_search" | "tree_traversal" | "stack" | "queue" | "graph_traversal" | "dynamic_programming",
    "exampleInput": any,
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
- Return ONLY pure JSON.
- No markdown.
- No explanation outside JSON.
- Do NOT include Manim code.
- executionSteps must describe algorithm operations clearly.
- narrationSteps must align with executionSteps.
- Choose the animation type that best matches the problem.

Structure-specific rules:
- For stack problems, use "type": "stack".
- For queue problems, use "type": "queue".
- For linked list problems, use "type": "linked_list".
- For binary tree / BST / traversal / level-order / depth problems, use "type": "tree_traversal".
- For graph BFS / DFS / connected components / province / traversal problems, use "type": "graph_traversal".
- For dynamic programming problems, use "type": "dynamic_programming".

Stack rules:
- Preserve exact input order in exampleInput.
- executionSteps must process characters/items in the same order as input.
- details should include:
  - "stack": current stack contents as an array
  - "currentChar" or "char": current symbol
  - "index": current input position
  - "result" or "status" for final answer

Queue rules:
- Preserve exact processing order in exampleInput.
- executionSteps must process values in the same order as input.
- details should include when possible:
  - "queue": current queue contents as an array
  - "currentValue" or "currentChar" or "value"
  - "index": current input position
  - "front": current front value
  - "rear": current rear value
  - "result" or "status" for final answer

Linked list rules:
- exampleInput should be an array of node values whenever possible.
- executionSteps.details should include linked-list state using keys such as:
  - "list": current visible node values as an array
  - "head": head node index
  - "tail": tail node index
  - "current": current node index
  - "prev": previous node index
  - "next": next node index
  - "slow": slow pointer index
  - "fast": fast pointer index
  - "middle" or "mid": middle node index
  - "result" or "status" for final answer

Tree rules:
- For binary tree problems, exampleInput should be a level-order array whenever possible, such as [3,9,20,null,null,15,7].
- executionSteps.details should include when possible:
  - "tree": current tree array if structure changes
  - "current" or "node" or "currentNode": current node value or index
  - "visited": list of visited node values or indices
  - "queue": queue contents for BFS / level order traversal
  - "depth" or "level" for depth/level-based problems
  - "found" when searching in a BST/tree
  - "resultList" for traversal order results
  - "result" or "status" for final answer

Graph rules:
- exampleInput should be an object like:
  {
    "nodes": [...],
    "edges": [[u,v], ...],
    "start": any optional start node
  }
- executionSteps.details should include when possible:
  - "nodes": node list if needed
  - "edges": edge list if needed
  - "current" or "node" or "currentNode": current node
  - "visited": list of visited nodes
  - "queue": queue contents for BFS
  - "stack": stack/path contents for DFS
  - "found": found node/value if searching
  - "result" or "status" for final answer

Dynamic programming rules:
- For 1D DP problems, details should include:
  - "dp": current DP array
  - "i" or "index": current position
  - "prev", "from1", "from2", or other dependency indices when possible
  - "formula" when possible
  - "result" or "status"
- For 2D DP problems, details should include:
  - "dp" or "table": current 2D DP matrix
  - "row" and "col" or "i" and "j"
  - dependency cells when possible, such as "fromA" and "fromB"
  - "formula" when possible
  - "result" or "status"
- For Climbing Stairs / Fibonacci / House Robber / Coin Change style problems, the DP state must reflect the real table update order.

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

function buildValidParenthesesStackPlan(exampleInput) {
  let inputString = "";

  if (typeof exampleInput === "string") {
    inputString = exampleInput;
  } else if (typeof exampleInput === "object" && exampleInput !== null) {
    inputString =
      exampleInput.input ||
      exampleInput.string ||
      exampleInput.s ||
      exampleInput.chars ||
      "";
  }

  inputString = String(inputString);

  const opening = new Set(["(", "[", "{"]);
  const matching = {
    ")": "(",
    "]": "[",
    "}": "{",
  };

  const stack = [];
  const executionSteps = [];
  let stepNo = 1;
  let isValid = true;

  executionSteps.push({
    step: stepNo++,
    action: "Initialize empty stack",
    details: {
      stack: [],
      index: -1,
      result: null,
    },
  });

  for (let i = 0; i < inputString.length; i++) {
    const ch = inputString[i];

    if (opening.has(ch)) {
      stack.push(ch);
      executionSteps.push({
        step: stepNo++,
        action: `Push opening bracket ${ch}`,
        details: {
          stack: [...stack],
          index: i,
          currentChar: ch,
          result: null,
        },
      });
    } else if (matching[ch]) {
      if (stack.length === 0) {
        executionSteps.push({
          step: stepNo++,
          action: `Closing bracket ${ch} found but stack is empty`,
          details: {
            stack: [],
            index: i,
            currentChar: ch,
            result: false,
            status: "invalid",
          },
        });
        isValid = false;
        break;
      }

      const top = stack[stack.length - 1];

      if (top !== matching[ch]) {
        executionSteps.push({
          step: stepNo++,
          action: `Top of stack ${top} does not match closing bracket ${ch}`,
          details: {
            stack: [...stack],
            index: i,
            currentChar: ch,
            top,
            result: false,
            status: "invalid",
          },
        });
        isValid = false;
        break;
      }

      stack.pop();
      executionSteps.push({
        step: stepNo++,
        action: `Pop matching opening bracket for ${ch}`,
        details: {
          stack: [...stack],
          index: i,
          currentChar: ch,
          result: null,
        },
      });
    } else {
      executionSteps.push({
        step: stepNo++,
        action: `Ignore non-bracket character ${ch}`,
        details: {
          stack: [...stack],
          index: i,
          currentChar: ch,
          result: null,
        },
      });
    }
  }

  if (isValid) {
    executionSteps.push({
      step: stepNo++,
      action:
        stack.length === 0
          ? "Stack is empty, expression is valid"
          : "Stack is not empty, expression is invalid",
      details: {
        stack: [...stack],
        index: inputString.length,
        result: stack.length === 0,
        status: stack.length === 0 ? "valid" : "invalid",
      },
    });
  }

  const narrationSteps = executionSteps.map((step) => {
    const details = step.details || {};

    if (step.action.includes("Initialize")) {
      return "We start with an empty stack.";
    }

    if (step.action.includes("Push")) {
      return `We read ${details.currentChar} and push it onto the stack.`;
    }

    if (step.action.includes("Pop matching")) {
      return `We read ${details.currentChar}, it matches the top of the stack, so we pop the opening bracket.`;
    }

    if (step.action.includes("does not match")) {
      return `We found ${details.currentChar}, but it does not match the top of the stack, so the expression is invalid.`;
    }

    if (step.action.includes("stack is empty")) {
      return `We found ${details.currentChar}, but the stack is empty, so the expression is invalid.`;
    }

    if ((details.status || "") === "valid") {
      return "After processing all characters, the stack is empty, so the expression is valid.";
    }

    if ((details.status || "") === "invalid") {
      return "After processing all characters, the stack is not empty, so the expression is invalid.";
    }

    return step.action;
  });

  return {
    type: "stack",
    exampleInput: inputString,
    executionSteps,
    narrationSteps,
  };
}

function repairStackAnimation(animation, narrationSteps = []) {
  if (!animation || animation.type !== "stack") {
    return { animation, narrationSteps };
  }

  const rebuilt = buildValidParenthesesStackPlan(animation.exampleInput);

  return {
    animation: rebuilt,
    narrationSteps: rebuilt.narrationSteps.length
      ? rebuilt.narrationSteps
      : narrationSteps,
  };
}

function extractQueueSequence(exampleInput) {
  if (typeof exampleInput === "string") {
    return exampleInput.split("");
  }

  if (Array.isArray(exampleInput)) {
    return [...exampleInput];
  }

  if (exampleInput && typeof exampleInput === "object") {
    const preferredKeys = [
      "input",
      "stream",
      "chars",
      "string",
      "s",
      "values",
      "items",
      "data",
      "queue",
    ];

    for (const key of preferredKeys) {
      if (key in exampleInput) {
        const value = exampleInput[key];
        if (typeof value === "string") return value.split("");
        if (Array.isArray(value)) return [...value];
      }
    }
  }

  return [];
}

function synthesizeQueueNarration(executionSteps) {
  return executionSteps.map((step) => {
    const details = step.details || {};
    const action = String(step.action || "").toLowerCase();

    if (action.includes("initialize")) {
      return "We start with an empty queue.";
    }

    if (action.includes("enqueue")) {
      const value =
        details.currentValue ?? details.currentChar ?? details.value ?? "";
      return `We add ${value} to the rear of the queue.`;
    }

    if (action.includes("dequeue")) {
      const value =
        details.currentValue ?? details.currentChar ?? details.value ?? "";
      return `We remove ${value} from the front of the queue.`;
    }

    if ((details.status || "") === "valid") {
      return "After processing all values, the queue is in a valid final state.";
    }

    if ((details.status || "") === "invalid") {
      return "After processing all values, the queue reaches an invalid state.";
    }

    if (details.result !== null && details.result !== undefined) {
      return `The current result is ${details.result}.`;
    }

    return step.action || "We process the current queue step.";
  });
}

function buildSimpleQueuePlan(exampleInput) {
  const sequence = extractQueueSequence(exampleInput);
  const queue = [];
  const executionSteps = [];
  let stepNo = 1;

  executionSteps.push({
    step: stepNo++,
    action: "Initialize empty queue",
    details: {
      queue: [],
      index: -1,
      front: null,
      rear: null,
      result: null,
    },
  });

  for (let i = 0; i < sequence.length; i++) {
    const value = sequence[i];
    queue.push(value);

    executionSteps.push({
      step: stepNo++,
      action: `Enqueue ${value}`,
      details: {
        queue: [...queue],
        index: i,
        currentValue: value,
        front: queue[0] ?? null,
        rear: queue[queue.length - 1] ?? null,
        result: null,
      },
    });
  }

  executionSteps.push({
    step: stepNo++,
    action: "Final queue state ready",
    details: {
      queue: [...queue],
      index: sequence.length,
      front: queue[0] ?? null,
      rear: queue[queue.length - 1] ?? null,
      status: "complete",
      result: queue.length,
    },
  });

  return {
    type: "queue",
    exampleInput,
    executionSteps,
    narrationSteps: synthesizeQueueNarration(executionSteps),
  };
}

function repairQueueAnimation(animation, narrationSteps = []) {
  if (!animation || animation.type !== "queue") {
    return { animation, narrationSteps };
  }

  const sequence = extractQueueSequence(animation.exampleInput);

  if (
    !Array.isArray(animation.executionSteps) ||
    animation.executionSteps.length === 0
  ) {
    const rebuilt = buildSimpleQueuePlan(animation.exampleInput);
    return {
      animation: rebuilt,
      narrationSteps: rebuilt.narrationSteps,
    };
  }

  let lastQueue = [];

  const repairedSteps = animation.executionSteps.map((rawStep, idx) => {
    const step = typeof rawStep?.step === "number" ? rawStep.step : idx + 1;
    const action = rawStep?.action || `Process queue step ${idx + 1}`;
    const details =
      rawStep?.details && typeof rawStep.details === "object"
        ? { ...rawStep.details }
        : {};

    let index =
      typeof details.index === "number"
        ? details.index
        : typeof details.currentIndex === "number"
          ? details.currentIndex
          : -1;

    if (sequence.length > 0) {
      index = Math.max(-1, Math.min(index, sequence.length - 1));
    }

    let currentValue =
      details.currentValue ??
      details.currentChar ??
      details.value ??
      details.char;

    if (currentValue === undefined && index >= 0 && index < sequence.length) {
      currentValue = sequence[index];
    }

    const lowerAction = String(action).toLowerCase();

    let queue;
    if (Array.isArray(details.queue)) {
      queue = [...details.queue];
    } else {
      queue = [...lastQueue];

      if (lowerAction.includes("enqueue") && currentValue !== undefined) {
        queue.push(currentValue);
      } else if (lowerAction.includes("dequeue") && queue.length > 0) {
        queue.shift();
      }
    }

    const normalizedDetails = {
      ...details,
      index,
      queue,
      front: queue.length > 0 ? queue[0] : null,
      rear: queue.length > 0 ? queue[queue.length - 1] : null,
      result: "result" in details ? details.result : null,
    };

    if (currentValue !== undefined) {
      normalizedDetails.currentValue = currentValue;
      if (typeof currentValue === "string" && currentValue.length === 1) {
        normalizedDetails.currentChar = currentValue;
      }
    }

    lastQueue = [...queue];

    return {
      step,
      action,
      details: normalizedDetails,
    };
  });

  const finalNarration =
    Array.isArray(narrationSteps) &&
    narrationSteps.length >= repairedSteps.length
      ? narrationSteps
      : synthesizeQueueNarration(repairedSteps);

  return {
    animation: {
      ...animation,
      executionSteps: repairedSteps,
    },
    narrationSteps: finalNarration,
  };
}

function extractLinkedListValues(exampleInput) {
  if (Array.isArray(exampleInput)) {
    return [...exampleInput];
  }

  if (exampleInput && typeof exampleInput === "object") {
    for (const key of [
      "list",
      "nodes",
      "values",
      "input",
      "data",
      "arr",
      "list1",
    ]) {
      if (Array.isArray(exampleInput[key])) {
        return [...exampleInput[key]];
      }
    }
  }

  return [];
}

function synthesizeLinkedListNarration(executionSteps) {
  return executionSteps.map((step) => {
    const details = step.details || {};
    const action = String(step.action || "").toLowerCase();

    if (action.includes("initialize")) {
      return "We start with the linked list and set up the initial pointers.";
    }

    if (action.includes("reverse")) {
      return "We update the pointers to reverse the direction of the linked list.";
    }

    if (action.includes("move slow")) {
      return "We move the slow pointer by one node.";
    }

    if (action.includes("move fast")) {
      return "We move the fast pointer by two nodes.";
    }

    if (action.includes("visit")) {
      return "We visit the current node in the linked list.";
    }

    if (action.includes("middle")) {
      return "The slow pointer identifies the middle of the linked list.";
    }

    if ((details.status || "") === "complete") {
      return "The linked list processing is complete.";
    }

    if (details.result !== null && details.result !== undefined) {
      return `The current result is ${details.result}.`;
    }

    return step.action || "We process the current linked list step.";
  });
}

function buildSimpleLinkedListPlan(exampleInput) {
  const values = extractLinkedListValues(exampleInput);
  const executionSteps = [];
  let stepNo = 1;

  executionSteps.push({
    step: stepNo++,
    action: "Initialize linked list",
    details: {
      list: [...values],
      head: values.length > 0 ? 0 : null,
      current: values.length > 0 ? 0 : null,
      result: null,
    },
  });

  for (let i = 0; i < values.length; i++) {
    executionSteps.push({
      step: stepNo++,
      action: `Visit node at index ${i}`,
      details: {
        list: [...values],
        head: values.length > 0 ? 0 : null,
        current: i,
        prev: i > 0 ? i - 1 : null,
        next: i < values.length - 1 ? i + 1 : null,
        currentValue: values[i],
        result: null,
      },
    });
  }

  executionSteps.push({
    step: stepNo++,
    action: "Linked list traversal complete",
    details: {
      list: [...values],
      head: values.length > 0 ? 0 : null,
      tail: values.length > 0 ? values.length - 1 : null,
      status: "complete",
      result: values.length,
    },
  });

  return {
    type: "linked_list",
    exampleInput,
    executionSteps,
    narrationSteps: synthesizeLinkedListNarration(executionSteps),
  };
}

function buildReverseLinkedListPlan(exampleInput) {
  const values = extractLinkedListValues(exampleInput);
  if (!values.length) {
    return buildSimpleLinkedListPlan(exampleInput);
  }

  const executionSteps = [];
  let stepNo = 1;

  executionSteps.push({
    step: stepNo++,
    action: "Initialize reverse pointers",
    details: {
      list: [...values],
      head: 0,
      prev: null,
      current: 0,
      next: values.length > 1 ? 1 : null,
      result: null,
    },
  });

  for (let i = 0; i < values.length; i++) {
    executionSteps.push({
      step: stepNo++,
      action: `Reverse link at node ${i}`,
      details: {
        list: [...values],
        head: 0,
        prev: i - 1 >= 0 ? i - 1 : null,
        current: i,
        next: i + 1 < values.length ? i + 1 : null,
        currentValue: values[i],
        result: null,
      },
    });
  }

  const reversed = [...values].reverse();

  executionSteps.push({
    step: stepNo++,
    action: "Reverse linked list complete",
    details: {
      list: reversed,
      head: 0,
      tail: reversed.length - 1,
      result: reversed,
      status: "complete",
    },
  });

  return {
    type: "linked_list",
    exampleInput,
    executionSteps,
    narrationSteps: synthesizeLinkedListNarration(executionSteps),
  };
}

function isReverseLinkedListProblem(animation, approach = {}) {
  const haystack = [
    approach?.title || "",
    approach?.description || "",
    animation?.type || "",
    ...(Array.isArray(animation?.executionSteps)
      ? animation.executionSteps.map((s) => s?.action || "")
      : []),
  ]
    .join(" ")
    .toLowerCase();

  return (
    haystack.includes("reverse linked list") || haystack.includes("reverse")
  );
}

function repairLinkedListAnimation(
  animation,
  narrationSteps = [],
  approach = {},
) {
  if (!animation || animation.type !== "linked_list") {
    return { animation, narrationSteps };
  }

  const baseValues = extractLinkedListValues(animation.exampleInput);

  if (
    !Array.isArray(animation.executionSteps) ||
    animation.executionSteps.length === 0
  ) {
    const rebuilt = isReverseLinkedListProblem(animation, approach)
      ? buildReverseLinkedListPlan(animation.exampleInput)
      : buildSimpleLinkedListPlan(animation.exampleInput);

    return {
      animation: rebuilt,
      narrationSteps: rebuilt.narrationSteps,
    };
  }

  const maxIndex = Math.max(0, baseValues.length - 1);

  const repairedSteps = animation.executionSteps.map((rawStep, idx) => {
    const step = typeof rawStep?.step === "number" ? rawStep.step : idx + 1;
    const action = rawStep?.action || `Process linked list step ${idx + 1}`;
    const details =
      rawStep?.details && typeof rawStep.details === "object"
        ? { ...rawStep.details }
        : {};

    const listValues = Array.isArray(details.list)
      ? [...details.list]
      : Array.isArray(details.nodes)
        ? [...details.nodes]
        : [...baseValues];

    const clampOrNull = (value) => {
      if (value === null || value === undefined) return null;
      if (typeof value !== "number") return null;
      if (listValues.length === 0) return null;
      return Math.max(0, Math.min(value, listValues.length - 1));
    };

    const normalizedDetails = {
      ...details,
      list: listValues,
      head: clampOrNull(details.head),
      tail: clampOrNull(details.tail),
      current: clampOrNull(details.current),
      prev: clampOrNull(details.prev),
      next: clampOrNull(details.next),
      slow: clampOrNull(details.slow),
      fast: clampOrNull(details.fast),
      middle: clampOrNull(details.middle),
      mid: clampOrNull(details.mid),
      result: "result" in details ? details.result : null,
    };

    if (typeof details.index === "number" && listValues.length > 0) {
      normalizedDetails.index = Math.max(
        0,
        Math.min(details.index, listValues.length - 1),
      );
    }

    return {
      step,
      action,
      details: normalizedDetails,
    };
  });

  const finalNarration =
    Array.isArray(narrationSteps) &&
    narrationSteps.length >= repairedSteps.length
      ? narrationSteps
      : synthesizeLinkedListNarration(repairedSteps);

  return {
    animation: {
      ...animation,
      executionSteps: repairedSteps,
    },
    narrationSteps: finalNarration,
  };
}

function extractTreeArray(exampleInput) {
  if (Array.isArray(exampleInput)) {
    return [...exampleInput].slice(0, 15);
  }

  if (exampleInput && typeof exampleInput === "object") {
    for (const key of [
      "tree",
      "nodes",
      "values",
      "input",
      "data",
      "array",
      "levelOrder",
    ]) {
      if (Array.isArray(exampleInput[key])) {
        return [...exampleInput[key]].slice(0, 15);
      }
    }
  }

  return [];
}

function synthesizeTreeNarration(executionSteps) {
  return executionSteps.map((step) => {
    const details = step.details || {};
    const action = String(step.action || "").toLowerCase();

    if (action.includes("initialize")) {
      return "We start with the binary tree and prepare the traversal.";
    }

    if (action.includes("visit")) {
      const node = details.current ?? details.node ?? details.currentNode ?? "";
      return `We visit node ${node}.`;
    }

    if (action.includes("enqueue")) {
      return "We add child nodes into the queue for later processing.";
    }

    if (action.includes("dequeue")) {
      return "We remove the next node from the queue to process it.";
    }

    if (action.includes("search")) {
      const node = details.current ?? details.node ?? details.currentNode ?? "";
      return `We compare the target with node ${node}.`;
    }

    if (details.found !== undefined && details.found !== null) {
      return `We found the target value ${details.found}.`;
    }

    if ((details.status || "") === "complete") {
      return "The tree processing is complete.";
    }

    if (Array.isArray(details.resultList)) {
      return `The traversal result so far is ${details.resultList.join(", ")}.`;
    }

    if (
      details.result !== null &&
      details.result !== undefined &&
      !Array.isArray(details.result)
    ) {
      return `The current result is ${details.result}.`;
    }

    return step.action || "We process the current tree step.";
  });
}

function buildSimpleTreeTraversalPlan(exampleInput) {
  const tree = extractTreeArray(exampleInput);
  const executionSteps = [];
  let stepNo = 1;
  const visited = [];
  const resultList = [];

  executionSteps.push({
    step: stepNo++,
    action: "Initialize tree traversal",
    details: {
      tree,
      visited: [],
      resultList: [],
      queue: [],
      result: null,
    },
  });

  for (let i = 0; i < tree.length; i++) {
    const value = tree[i];
    if (value === null || value === undefined) continue;

    visited.push(value);
    resultList.push(value);

    executionSteps.push({
      step: stepNo++,
      action: `Visit node ${value}`,
      details: {
        tree,
        current: value,
        visited: [...visited],
        resultList: [...resultList],
        queue: [],
        result: null,
      },
    });
  }

  executionSteps.push({
    step: stepNo++,
    action: "Tree traversal complete",
    details: {
      tree,
      visited: [...visited],
      resultList: [...resultList],
      status: "complete",
      result: [...resultList],
    },
  });

  return {
    type: "tree_traversal",
    exampleInput,
    executionSteps,
    narrationSteps: synthesizeTreeNarration(executionSteps),
  };
}

function buildLevelOrderTreePlan(exampleInput) {
  const tree = extractTreeArray(exampleInput);
  const executionSteps = [];
  let stepNo = 1;

  const queue = [];
  const resultList = [];
  const visited = [];

  executionSteps.push({
    step: stepNo++,
    action: "Initialize level order traversal",
    details: {
      tree,
      queue:
        tree.length && tree[0] !== null && tree[0] !== undefined
          ? [tree[0]]
          : [],
      visited: [],
      resultList: [],
      level: 0,
      result: null,
    },
  });

  if (tree.length && tree[0] !== null && tree[0] !== undefined) {
    queue.push(0);
  }

  while (queue.length > 0) {
    const idx = queue.shift();
    const value = tree[idx];
    if (value === null || value === undefined) continue;

    visited.push(value);
    resultList.push(value);

    const left = 2 * idx + 1;
    const right = 2 * idx + 2;

    if (left < tree.length && tree[left] !== null && tree[left] !== undefined) {
      queue.push(left);
    }
    if (
      right < tree.length &&
      tree[right] !== null &&
      tree[right] !== undefined
    ) {
      queue.push(right);
    }

    executionSteps.push({
      step: stepNo++,
      action: `Visit node ${value} in level order`,
      details: {
        tree,
        current: value,
        visited: [...visited],
        resultList: [...resultList],
        queue: queue.map((i) => tree[i]),
        result: null,
      },
    });
  }

  executionSteps.push({
    step: stepNo++,
    action: "Level order traversal complete",
    details: {
      tree,
      visited: [...visited],
      resultList: [...resultList],
      queue: [],
      status: "complete",
      result: [...resultList],
    },
  });

  return {
    type: "tree_traversal",
    exampleInput,
    executionSteps,
    narrationSteps: synthesizeTreeNarration(executionSteps),
  };
}

function isLevelOrderProblem(animation, approach = {}) {
  const text = [
    approach?.title || "",
    approach?.description || "",
    ...(Array.isArray(animation?.executionSteps)
      ? animation.executionSteps.map((s) => s?.action || "")
      : []),
  ]
    .join(" ")
    .toLowerCase();

  return (
    text.includes("level order") ||
    text.includes("breadth first") ||
    text.includes("bfs")
  );
}

function repairTreeAnimation(animation, narrationSteps = [], approach = {}) {
  if (!animation || animation.type !== "tree_traversal") {
    return { animation, narrationSteps };
  }

  const tree = extractTreeArray(animation.exampleInput);

  if (
    !Array.isArray(animation.executionSteps) ||
    animation.executionSteps.length === 0
  ) {
    const rebuilt = isLevelOrderProblem(animation, approach)
      ? buildLevelOrderTreePlan(animation.exampleInput)
      : buildSimpleTreeTraversalPlan(animation.exampleInput);

    return {
      animation: rebuilt,
      narrationSteps: rebuilt.narrationSteps,
    };
  }

  const repairedSteps = animation.executionSteps.map((rawStep, idx) => {
    const step = typeof rawStep?.step === "number" ? rawStep.step : idx + 1;
    const action = rawStep?.action || `Process tree step ${idx + 1}`;
    const details =
      rawStep?.details && typeof rawStep.details === "object"
        ? { ...rawStep.details }
        : {};

    const normalizedTree = Array.isArray(details.tree)
      ? [...details.tree].slice(0, 15)
      : tree;

    const normalizedDetails = {
      ...details,
      tree: normalizedTree,
      visited: Array.isArray(details.visited) ? [...details.visited] : [],
      queue: Array.isArray(details.queue) ? [...details.queue] : [],
      resultList: Array.isArray(details.resultList)
        ? [...details.resultList]
        : Array.isArray(details.result)
          ? [...details.result]
          : [],
      result: "result" in details ? details.result : null,
    };

    return {
      step,
      action,
      details: normalizedDetails,
    };
  });

  const finalNarration =
    Array.isArray(narrationSteps) &&
    narrationSteps.length >= repairedSteps.length
      ? narrationSteps
      : synthesizeTreeNarration(repairedSteps);

  return {
    animation: {
      ...animation,
      executionSteps: repairedSteps,
    },
    narrationSteps: finalNarration,
  };
}

function extractGraphData(exampleInput) {
  if (
    !exampleInput ||
    typeof exampleInput !== "object" ||
    Array.isArray(exampleInput)
  ) {
    return { nodes: [], edges: [], start: null };
  }

  const nodes = Array.isArray(exampleInput.nodes)
    ? [...exampleInput.nodes].slice(0, 10)
    : [];
  const edges = Array.isArray(exampleInput.edges)
    ? [...exampleInput.edges].slice(0, 20)
    : [];
  const start = "start" in exampleInput ? exampleInput.start : null;

  return { nodes, edges, start };
}

function synthesizeGraphNarration(executionSteps) {
  return executionSteps.map((step) => {
    const details = step.details || {};
    const action = String(step.action || "").toLowerCase();

    if (action.includes("initialize")) {
      return "We start by preparing the graph traversal.";
    }

    if (action.includes("visit")) {
      const node = details.current ?? details.node ?? details.currentNode ?? "";
      return `We visit node ${node}.`;
    }

    if (action.includes("enqueue")) {
      return "We add neighboring nodes into the queue.";
    }

    if (action.includes("dequeue")) {
      return "We remove the next node from the queue to process it.";
    }

    if (action.includes("push")) {
      return "We add the node into the stack for depth-first processing.";
    }

    if (details.found !== undefined && details.found !== null) {
      return `We found the target node ${details.found}.`;
    }

    if ((details.status || "") === "complete") {
      return "The graph processing is complete.";
    }

    if (Array.isArray(details.visited)) {
      return `The visited nodes so far are ${details.visited.join(", ")}.`;
    }

    return step.action || "We process the current graph step.";
  });
}

function buildSimpleGraphTraversalPlan(exampleInput) {
  const { nodes, edges, start } = extractGraphData(exampleInput);
  const executionSteps = [];
  let stepNo = 1;

  const visited = [];

  executionSteps.push({
    step: stepNo++,
    action: "Initialize graph traversal",
    details: {
      nodes,
      edges,
      start,
      visited: [],
      queue: [],
      result: null,
    },
  });

  for (const node of nodes) {
    visited.push(node);
    executionSteps.push({
      step: stepNo++,
      action: `Visit node ${node}`,
      details: {
        nodes,
        edges,
        current: node,
        visited: [...visited],
        queue: [],
        result: null,
      },
    });
  }

  executionSteps.push({
    step: stepNo++,
    action: "Graph traversal complete",
    details: {
      nodes,
      edges,
      visited: [...visited],
      status: "complete",
      result: [...visited],
    },
  });

  return {
    type: "graph_traversal",
    exampleInput,
    executionSteps,
    narrationSteps: synthesizeGraphNarration(executionSteps),
  };
}

function buildBFSGraphPlan(exampleInput) {
  const { nodes, edges, start } = extractGraphData(exampleInput);
  const executionSteps = [];
  let stepNo = 1;

  const adjacency = new Map();
  for (const node of nodes) adjacency.set(node, []);

  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length < 2) continue;
    const [u, v] = edge;
    if (adjacency.has(u) && adjacency.has(v)) {
      adjacency.get(u).push(v);
      adjacency.get(v).push(u);
    }
  }

  const bfsStart = start !== null && start !== undefined ? start : nodes[0];
  const queue = [];
  const visitedSet = new Set();
  const visitedOrder = [];

  executionSteps.push({
    step: stepNo++,
    action: "Initialize BFS traversal",
    details: {
      nodes,
      edges,
      start: bfsStart,
      visited: [],
      queue: bfsStart !== undefined ? [bfsStart] : [],
      result: null,
    },
  });

  if (bfsStart !== undefined) {
    queue.push(bfsStart);
    visitedSet.add(bfsStart);
  }

  while (queue.length > 0) {
    const current = queue.shift();
    visitedOrder.push(current);

    for (const neighbor of adjacency.get(current) || []) {
      if (!visitedSet.has(neighbor)) {
        visitedSet.add(neighbor);
        queue.push(neighbor);
      }
    }

    executionSteps.push({
      step: stepNo++,
      action: `Visit node ${current} in BFS`,
      details: {
        nodes,
        edges,
        current,
        visited: [...visitedOrder],
        queue: [...queue],
        result: null,
      },
    });
  }

  executionSteps.push({
    step: stepNo++,
    action: "BFS traversal complete",
    details: {
      nodes,
      edges,
      visited: [...visitedOrder],
      queue: [],
      status: "complete",
      result: [...visitedOrder],
    },
  });

  return {
    type: "graph_traversal",
    exampleInput,
    executionSteps,
    narrationSteps: synthesizeGraphNarration(executionSteps),
  };
}

function isBFSGraphProblem(animation, approach = {}) {
  const text = [
    approach?.title || "",
    approach?.description || "",
    ...(Array.isArray(animation?.executionSteps)
      ? animation.executionSteps.map((s) => s?.action || "")
      : []),
  ]
    .join(" ")
    .toLowerCase();

  return (
    text.includes("bfs") ||
    text.includes("breadth first") ||
    text.includes("queue")
  );
}

function repairGraphAnimation(animation, narrationSteps = [], approach = {}) {
  if (!animation || animation.type !== "graph_traversal") {
    return { animation, narrationSteps };
  }

  const { nodes, edges, start } = extractGraphData(animation.exampleInput);

  if (
    !Array.isArray(animation.executionSteps) ||
    animation.executionSteps.length === 0
  ) {
    const rebuilt = isBFSGraphProblem(animation, approach)
      ? buildBFSGraphPlan(animation.exampleInput)
      : buildSimpleGraphTraversalPlan(animation.exampleInput);

    return {
      animation: rebuilt,
      narrationSteps: rebuilt.narrationSteps,
    };
  }

  const repairedSteps = animation.executionSteps.map((rawStep, idx) => {
    const step = typeof rawStep?.step === "number" ? rawStep.step : idx + 1;
    const action = rawStep?.action || `Process graph step ${idx + 1}`;
    const details =
      rawStep?.details && typeof rawStep.details === "object"
        ? { ...rawStep.details }
        : {};

    const normalizedDetails = {
      ...details,
      nodes: Array.isArray(details.nodes)
        ? [...details.nodes].slice(0, 10)
        : nodes,
      edges: Array.isArray(details.edges)
        ? [...details.edges].slice(0, 20)
        : edges,
      visited: Array.isArray(details.visited) ? [...details.visited] : [],
      queue: Array.isArray(details.queue) ? [...details.queue] : [],
      stack: Array.isArray(details.stack) ? [...details.stack] : [],
      start: "start" in details ? details.start : start,
      result: "result" in details ? details.result : null,
    };

    return {
      step,
      action,
      details: normalizedDetails,
    };
  });

  const finalNarration =
    Array.isArray(narrationSteps) &&
    narrationSteps.length >= repairedSteps.length
      ? narrationSteps
      : synthesizeGraphNarration(repairedSteps);

  return {
    animation: {
      ...animation,
      executionSteps: repairedSteps,
    },
    narrationSteps: finalNarration,
  };
}

function extractDPSeed(exampleInput) {
  if (typeof exampleInput === "number") {
    return { kind: "number", value: exampleInput };
  }

  if (Array.isArray(exampleInput)) {
    return { kind: "array", value: [...exampleInput] };
  }

  if (exampleInput && typeof exampleInput === "object") {
    if (typeof exampleInput.n === "number")
      return { kind: "number", value: exampleInput.n };
    if (typeof exampleInput.amount === "number")
      return { kind: "number", value: exampleInput.amount };
    if (Array.isArray(exampleInput.nums))
      return { kind: "array", value: [...exampleInput.nums] };
    if (Array.isArray(exampleInput.arr))
      return { kind: "array", value: [...exampleInput.arr] };
    if (Array.isArray(exampleInput.values))
      return { kind: "array", value: [...exampleInput.values] };
    if (Array.isArray(exampleInput.dp))
      return { kind: "dp", value: [...exampleInput.dp] };
    if (Array.isArray(exampleInput.table))
      return { kind: "table", value: [...exampleInput.table] };
  }

  return { kind: "unknown", value: null };
}

function synthesizeDPNarration(executionSteps) {
  return executionSteps.map((step) => {
    const details = step.details || {};
    const action = String(step.action || "").toLowerCase();

    if (action.includes("initialize")) {
      return "We initialize the dynamic programming table.";
    }

    if (
      action.includes("fill") ||
      action.includes("calculate") ||
      action.includes("update")
    ) {
      const idx =
        details.i ?? details.index ?? details.idx ?? details.row ?? "";
      return `We compute the next DP state at position ${idx}.`;
    }

    if (details.formula) {
      return `We use the relation ${details.formula} to update the DP state.`;
    }

    if ((details.status || "") === "complete") {
      return "The dynamic programming computation is complete.";
    }

    if (details.result !== null && details.result !== undefined) {
      return `The current result is ${details.result}.`;
    }

    return step.action || "We process the current DP step.";
  });
}

function buildClimbingStairsPlan(exampleInput) {
  let n = 0;
  if (typeof exampleInput === "number") n = exampleInput;
  else if (
    exampleInput &&
    typeof exampleInput === "object" &&
    typeof exampleInput.n === "number"
  )
    n = exampleInput.n;

  n = Math.max(0, Number(n) || 0);

  const dp = new Array(n + 1).fill(0);
  const executionSteps = [];
  let stepNo = 1;

  executionSteps.push({
    step: stepNo++,
    action: "Initialize DP array",
    details: {
      dp: [...dp],
      result: null,
    },
  });

  if (n >= 0) dp[0] = 1;
  executionSteps.push({
    step: stepNo++,
    action: "Set base case dp[0] = 1",
    details: {
      dp: [...dp],
      index: 0,
      formula: "dp[0] = 1",
      result: null,
    },
  });

  if (n >= 1) {
    dp[1] = 1;
    executionSteps.push({
      step: stepNo++,
      action: "Set base case dp[1] = 1",
      details: {
        dp: [...dp],
        index: 1,
        formula: "dp[1] = 1",
        result: null,
      },
    });
  }

  for (let i = 2; i <= n; i++) {
    dp[i] = dp[i - 1] + dp[i - 2];
    executionSteps.push({
      step: stepNo++,
      action: `Calculate dp[${i}]`,
      details: {
        dp: [...dp],
        i,
        prev: i - 1,
        from1: i - 1,
        from2: i - 2,
        formula: `dp[${i}] = dp[${i - 1}] + dp[${i - 2}]`,
        result: null,
      },
    });
  }

  executionSteps.push({
    step: stepNo++,
    action: "DP computation complete",
    details: {
      dp: [...dp],
      status: "complete",
      result: dp[n] ?? 0,
    },
  });

  return {
    type: "dynamic_programming",
    exampleInput,
    executionSteps,
    narrationSteps: synthesizeDPNarration(executionSteps),
  };
}

function buildSimple1DDPPlan(exampleInput) {
  const seed = extractDPSeed(exampleInput);
  const executionSteps = [];
  let stepNo = 1;

  let values = [];
  if (seed.kind === "array") {
    values = [...seed.value];
  } else if (seed.kind === "dp") {
    values = [...seed.value];
  } else if (seed.kind === "number") {
    values = new Array(seed.value + 1).fill(0);
  }

  executionSteps.push({
    step: stepNo++,
    action: "Initialize DP array",
    details: {
      dp: [...values],
      result: null,
    },
  });

  for (let i = 0; i < values.length; i++) {
    executionSteps.push({
      step: stepNo++,
      action: `Process DP index ${i}`,
      details: {
        dp: [...values],
        i,
        index: i,
        result: null,
      },
    });
  }

  executionSteps.push({
    step: stepNo++,
    action: "DP computation complete",
    details: {
      dp: [...values],
      status: "complete",
      result: values.length ? values[values.length - 1] : 0,
    },
  });

  return {
    type: "dynamic_programming",
    exampleInput,
    executionSteps,
    narrationSteps: synthesizeDPNarration(executionSteps),
  };
}

function isClimbingStairsProblem(animation, approach = {}) {
  const text = [
    approach?.title || "",
    approach?.description || "",
    ...(Array.isArray(animation?.executionSteps)
      ? animation.executionSteps.map((s) => s?.action || "")
      : []),
  ]
    .join(" ")
    .toLowerCase();

  return text.includes("climbing stairs") || text.includes("climb stairs");
}

function repairDPAnimation(animation, narrationSteps = [], approach = {}) {
  if (!animation || animation.type !== "dynamic_programming") {
    return { animation, narrationSteps };
  }

  if (
    !Array.isArray(animation.executionSteps) ||
    animation.executionSteps.length === 0
  ) {
    const rebuilt = isClimbingStairsProblem(animation, approach)
      ? buildClimbingStairsPlan(animation.exampleInput)
      : buildSimple1DDPPlan(animation.exampleInput);

    return {
      animation: rebuilt,
      narrationSteps: rebuilt.narrationSteps,
    };
  }

  const repairedSteps = animation.executionSteps.map((rawStep, idx) => {
    const step = typeof rawStep?.step === "number" ? rawStep.step : idx + 1;
    const action = rawStep?.action || `Process DP step ${idx + 1}`;
    const details =
      rawStep?.details && typeof rawStep.details === "object"
        ? { ...rawStep.details }
        : {};

    const normalizedDetails = {
      ...details,
      dp: Array.isArray(details.dp) ? [...details.dp] : details.dp,
      table: Array.isArray(details.table) ? [...details.table] : details.table,
      result: "result" in details ? details.result : null,
    };

    return {
      step,
      action,
      details: normalizedDetails,
    };
  });

  const finalNarration =
    Array.isArray(narrationSteps) &&
    narrationSteps.length >= repairedSteps.length
      ? narrationSteps
      : synthesizeDPNarration(repairedSteps);

  return {
    animation: {
      ...animation,
      executionSteps: repairedSteps,
    },
    narrationSteps: finalNarration,
  };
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

    case "queue":
      return generateQueueScript(animation, narrationSteps);

    case "linked_list":
      return generateLinkedListScript(animation, narrationSteps);

    case "tree_traversal":
      return generateTreeScript(animation, narrationSteps);

    case "graph_traversal":
      return generateGraphScript(animation, narrationSteps);

    case "dynamic_programming":
      return generateDPScript(animation, narrationSteps);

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
    let steps = narrationSteps || [];

    console.log("Narration received:", steps);

    if (!approach) {
      return res.status(400).json({ error: "Approach details are required" });
    }

    console.log("---------------------");
    console.log("Generating animation with audio for:", approach.title);

    let animationData = normalizeAnimationPlan(approach.animation);

    const repairedStack = repairStackAnimation(animationData, steps);
    animationData = repairedStack.animation;
    steps = repairedStack.narrationSteps;

    const repairedQueue = repairQueueAnimation(animationData, steps);
    animationData = repairedQueue.animation;
    steps = repairedQueue.narrationSteps;

    const repairedLinkedList = repairLinkedListAnimation(
      animationData,
      steps,
      approach,
    );
    animationData = repairedLinkedList.animation;
    steps = repairedLinkedList.narrationSteps;

    const repairedTree = repairTreeAnimation(animationData, steps, approach);
    animationData = repairedTree.animation;
    steps = repairedTree.narrationSteps;

    const repairedGraph = repairGraphAnimation(animationData, steps, approach);
    animationData = repairedGraph.animation;
    steps = repairedGraph.narrationSteps;

    const repairedDP = repairDPAnimation(animationData, steps, approach);
    animationData = repairedDP.animation;
    steps = repairedDP.narrationSteps;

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
