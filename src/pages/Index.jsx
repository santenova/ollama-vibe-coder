import React, { useState, useEffect, useRef } from 'react';
import Navbar from '../components/Navbar';
import Select from 'react-select';
import { BsStars, BsStopCircle } from 'react-icons/bs';
import { HiOutlineCode } from 'react-icons/hi';
import Editor from '@monaco-editor/react';
import { IoCloseSharp, IoCopy } from 'react-icons/io5';
import { PiExportBold } from 'react-icons/pi';
import { ImNewTab } from 'react-icons/im';
import { FiRefreshCcw } from 'react-icons/fi';
import { toast } from 'react-toastify';
import {
  Copy,
  Download,
  Loader2,
  Maximize2,
  RefreshCw,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
const OLLAMA_BASE_URL = "http://localhost:11434";

const selectStyles = {
  control: (base) => ({
    ...base,
    backgroundColor: "#111",
    borderColor: "#333",
    color: "#fff",
    boxShadow: "none",
    "&:hover": { borderColor: "#555" }
  }),
  menu: (base) => ({
    ...base,
    backgroundColor: "#111",
    color: "#fff",
    zIndex: 50
  }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected
      ? "#333"
      : state.isFocused
        ? "#222"
        : "#111",
    color: "#fff",
    "&:active": { backgroundColor: "#444" }
  }),
  singleValue: (base) => ({ ...base, color: "#fff" }),
  placeholder: (base) => ({ ...base, color: "#aaa" }),
  input: (base) => ({ ...base, color: "#fff" })
};




const Index = () => {
  const options = [
    { value: 'html-css', label: 'HTML + CSS' },
    { value: 'html-tailwind', label: 'HTML + Tailwind CSS' },
    { value: 'html-bootstrap', label: 'HTML + Bootstrap' },
    { value: 'html-css-js', label: 'HTML + CSS + JS' },
    { value: 'html-tailwind-bootstrap', label: 'HTML + Tailwind + Bootstrap' },
  ];

  const [outputScreen, setOutputScreen] = useState(false);
  const [tab, setTab] = useState(1);
  const [prompt, setPrompt] = useState("");
  
  const [selectedModel, setSelectedModel] = useState("llama3:latest");
  const [frameWork, setFrameWork] = useState(options[0]);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [isNewTabOpen, setIsNewTabOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [improving, setImproving] = useState(false);

  const [improvingPrompt, setImprovingPrompt] = useState(false);

  // Dynamic Ollama Models State
  const [models, setModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);

  // AbortController reference for cancelling active streams
  const abortControllerRef = useRef(null);

  // Fetch installed local Ollama models
  const fetchModels = async () => {
    try {
      setLoadingModels(true);
      const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
      if (!res.ok) throw new Error("Failed to fetch models");
      const data = await res.json();

      const formattedModels = (data.models || []).map((m) => ({
        value: m.name,
        label: m.name
      }));

      setModels(formattedModels);
      if (formattedModels.length > 0 && !selectedModel) {
        setSelectedModel(formattedModels[0]);
      }
    } catch (err) {
      console.error("Ollama models fetch error:", err);
      toast.error("Could not load Ollama models. Is Ollama running?");
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    fetchModels();
    // Abort any running stream if component unmounts
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Clean markdown code fences progressively during streaming
  function cleanStreamedCode(rawText) {
    return rawText
      .replace(/^```(?:\w+)?\r?\n?/, '')
      .replace(/```$/, '')
      .trimStart();
  }

  // Stop active generation
  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

// Improve user prompt using local Ollama SSE streaming
async function improvePrompt() {
 
  if (improvingPrompt) return; // Verhindert Doppel-Trigger während des Streams
  if (improvingPrompt) return; // Verhindert Doppel-Trigger während des Streams

  const originalPrompt = (prompt || "").trim();
  if (!originalPrompt) {
    return toast.error("Please write a short prompt first");
  }
  if (!selectedModel?.value) {
    return toast.error("Please select an Ollama model first");
  }

  if (abortControllerRef.current) {
    abortControllerRef.current.abort();
  }

  const controller = new AbortController();
  abortControllerRef.current = controller;

  try {
    setImprovingPrompt(true);
    setPrompt(""); // Clear textarea so the improved prompt streams in live

    const response = await fetch(`${OLLAMA_BASE_URL}/v1/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer ollama",
      },
      body: JSON.stringify({
        model: selectedModel.value,
        temperature: 0.4,
        stream: true,
        messages: [
          {
            role: "system",
            content: `You are an expert prompt engineer. Rewrite the user's component idea into a detailed, actionable prompt for any code component `,
          },
          {
            role: "user",
            content: `Rewrite and expand this prompt:\n"${originalPrompt}"`,
          },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status} ${response.statusText}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let accumulated = "";
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) continue;

        const dataStr = trimmed.replace(/^data:\s*/, "");
        if (dataStr === "[DONE]") break;

        try {
          const parsed = JSON.parse(dataStr);
          const delta = parsed.choices?.[0]?.delta?.content || "";
          if (delta) {
            accumulated += delta;
            const cleaned = accumulated
              .replace(/<think>[\s\S]*?<\/think>/g, "")
              .trimStart();
            setPrompt(cleaned);
          }
        } catch {
          // Ignore partial JSON chunks
        }
      }
    }

    // Falls das Modell nur <think> oder gar nichts zurückgibt, Originaltext behalten
    if (!accumulated.replace(/<think>[\s\S]*?<\/think>/g, "").trim()) {
      setPrompt(originalPrompt);
    }

    toast.success("Prompt enhanced!");
  } catch (error) {
    setPrompt(originalPrompt);
    if (error.name === "AbortError") {
      toast.info("Prompt improvement stopped");
    } else {
      console.error("Prompt Improvement Error:", error);
      toast.error("Failed to improve prompt.");
    }
  } finally {
    setImprovingPrompt(false);
    abortControllerRef.current = null;
  }
}

  // Generate code with real-time OpenAI-conformant SSE streaming
  async function getResponse() {
    if (!prompt.trim()) return toast.error("Please describe your component first");
    if (!selectedModel) return toast.error("Please select an Ollama model first");

    // Cancel any existing stream before starting a new one
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setLoading(true);
      setCode("");
      setTab(1);
      setOutputScreen(true);

      const response = await fetch(`${OLLAMA_BASE_URL}/v1/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer ollama"
        },
        body: JSON.stringify({
          model: selectedModel.value,
          temperature: 0.2,
          stream: true,
          messages: [
            {
              role: "system",
              content: `You are an experienced programmer with expertise in web development and UI/UX design. You create modern, animated, and fully responsive UI components. You are highly skilled in HTML, CSS, Tailwind CSS, Bootstrap, JavaScript, React, Next.js, Vue.js, Angular, and more.

Requirements:
- The code must be clean, well-structured, and easy to understand.
- Optimize for SEO where applicable.
- Focus on creating a modern, animated, and responsive UI design.
- Include high-quality hover effects, shadows, animations, colors, and typography.
- Return ONLY the code, formatted properly in Markdown fenced code blocks.
- Do NOT include explanations, text, comments, or anything else besides the code.`
            },
            {
              role: "user",
              content: `${prompt}`
            }
          ]
        })
      });

      if (!response.ok) {
        throw new Error(`Ollama API error: ${response.status} ${response.statusText}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let accumulatedRaw = "";
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data:")) continue;

          const dataStr = trimmed.replace(/^data:\s*/, "");
          if (dataStr === "[DONE]") break;

          try {
            const parsed = JSON.parse(dataStr);
            const delta = parsed.choices?.[0]?.delta?.content || "";
            if (delta) {
              accumulatedRaw += delta;
              setCode(cleanStreamedCode(accumulatedRaw));
            }
          } catch {
            // Ignore partial JSON chunks
          }
        }
      }

      toast.success("Component generated!");
    } catch (error) {
      if (error.name === "AbortError") {
        toast.info("Generation stopped");
      } else {
        console.error("Ollama Streaming Error:", error);
        toast.error("Stream interrupted. Check Ollama server & CORS settings.");
      }
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  }

  // Copy Code
  const copyCode = async () => {
    if (!code.trim()) return toast.error("No code to copy");
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Code copied to clipboard");
    } catch (err) {
      console.error('Failed to copy: ', err);
      toast.error("Failed to copy");
    }
  };

  // Download Code
  const downloadFile = () => {
    if (!code.trim()) return toast.error("No code to download");

    const fileName = "GenUI-Code.html";
    const blob = new Blob([code], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("File downloaded");
  };

return (
  <>
    <Navbar />

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 px-6 lg:px-16">
      {/* Left Section */}
      <div className="w-full py-6 rounded-xl bg-[#141319] mt-5 p-5">
        <h3 className='text-[25px] font-semibold sp-text'>AI Component Generator</h3>
        <p className='text-gray-400 mt-2 text-[16px]'>Describe your component and let local AI code it for you.</p>

        {/* Local Model Selector */}
        <div className="flex items-center justify-between mt-4">
          <p className='text-[15px] font-[700]'>Ollama Model</p>
          <button
            type="button"
            onClick={fetchModels}
            disabled={loadingModels || loading || improvingPrompt}
            className="text-xs text-purple-400 hover:text-purple-300 flex items-center gap-1 disabled:opacity-50"
          >
            <FiRefreshCcw className={loadingModels ? "animate-spin" : ""} />
            Refresh Models
          </button>
        </div>
        <Select
          className='mt-2'
          options={models}
          value={selectedModel}
          isLoading={loadingModels}
          isDisabled={loading || improvingPrompt}
          placeholder={models.length === 0 ? "No local models found..." : "Select a model..."}
          styles={selectStyles}
          onChange={(selected) => setSelectedModel(selected)}
        />

        {/* Framework Selector */}
        <p className='text-[15px] font-[700] mt-4'>Framework</p>
        <Select
          className='mt-2'
          options={options}
          value={frameWork}
          isDisabled={loading || improvingPrompt}
          styles={selectStyles}
          onChange={(selected) => setFrameWork(selected)}
        />
        
        {/* Prompt Input */}
        <div className="flex items-center justify-between mt-5">
          <p className='text-[15px] font-[700]'>Describe your component</p>
                      <button
              onClick={improvePrompt}
              disabled={improving || loading}
              className="px-4 py-2 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-gray-200 font-medium text-sm flex items-center gap-2 transition-all"
            >
              {improving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Improving...
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4 text-purple-400" />
                  Improve Prompt
                </>
              )}
            </button>

            
            
        </div>

        <textarea
          onChange={(e) => setPrompt(e.target.value)}
          value={prompt}
          disabled={loading || improvingPrompt}
          className='w-full min-h-[180px] rounded-xl bg-[#09090B] mt-3 p-3 text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-purple-500 resize-none disabled:opacity-60'
          placeholder="Describe your component in detail and AI will generate it..."
        ></textarea>

        <div className="flex items-center justify-between mt-3">
          <p className='text-gray-400 text-sm'>
            {loading
              ? "Streaming tokens from Ollama..."
              : improvingPrompt
                ? "Enhancing your prompt..."
                : "Click generate to stream code"}
          </p>
          {loading ? (
            <button
              onClick={stopGeneration}
              className="flex items-center p-3 rounded-lg border-0 bg-red-600 hover:bg-red-700 px-5 gap-2 transition-all active:scale-95 text-white"
            >
              <BsStopCircle />
              Stop
            </button>
          ) : (
            <button
              onClick={getResponse}
              disabled={improvingPrompt}
              className="flex items-center p-3 rounded-lg border-0 bg-gradient-to-r from-purple-400 to-purple-600 px-5 gap-2 transition-all hover:opacity-80 hover:scale-105 active:scale-95 text-white disabled:opacity-50 disabled:pointer-events-none"
            >
              <BsStars />
              Generate
            </button>
          )}
        </div>
      </div>

      {/* Right Section */}
      <div className="relative mt-5 w-full h-[80vh] bg-[#141319] rounded-xl overflow-hidden flex flex-col">
        {
          !outputScreen ? (
            <div className="w-full h-full flex items-center flex-col justify-center">
              <div className="p-5 w-[70px] flex items-center justify-center text-[30px] h-[70px] rounded-full bg-gradient-to-r from-purple-400 to-purple-600">
                <HiOutlineCode />
              </div>
              <p className='text-[16px] text-gray-400 mt-3'>Your component & code will appear here.</p>
            </div>
          ) : (
            <>
              
              {/* Tabs */}
              <div className="bg-[#17171C] w-full h-[50px] flex items-center gap-3 px-3 shrink-0">
                <button
                  onClick={() => setTab(1)}
                  className={`w-1/2 py-2 rounded-lg transition-all ${tab === 1 ? "bg-purple-600 text-white" : "bg-zinc-800 text-gray-300"}`}
                >
                  Code
                </button>
                <button
                  onClick={() => setTab(2)}
                  disabled={loading}
                  className={`w-1/2 py-2 rounded-lg transition-all disabled:opacity-50 ${tab === 2 ? "bg-purple-600 text-white" : "bg-zinc-800 text-gray-300"}`}
                >
                  Preview
                </button>
              </div>

              {/* Toolbar */}
              <div className="bg-[#17171C] w-full h-[50px] flex items-center justify-between px-4 border-t border-zinc-800 shrink-0">
                <p className='font-bold text-gray-200'>{tab === 1 ? "Code Editor" : "Live Preview"}</p>
                <div className="flex items-center gap-2">
                  {tab === 1 ? (
                    <>
                      <button
                        onClick={copyCode}
                        title="Copy Code"
                        className="w-9 h-9 rounded-lg border border-zinc-800 flex items-center justify-center hover:bg-zinc-800 transition-all"
                      >
                        <IoCopy />
                      </button>
                      <button
                        onClick={downloadFile}
                        title="Export HTML"
                        className="w-9 h-9 rounded-lg border border-zinc-800 flex items-center justify-center hover:bg-zinc-800 transition-all"
                      >
                        <PiExportBold />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => setIsNewTabOpen(true)}
                        title="Fullscreen Preview"
                        className="w-9 h-9 rounded-lg border border-zinc-800 flex items-center justify-center hover:bg-zinc-800 transition-all"
                      >
                        <ImNewTab />
                      </button>
                      <button
                        onClick={() => setRefreshKey(prev => prev + 1)}
                        title="Refresh Preview"
                        className="w-9 h-9 rounded-lg border border-zinc-800 flex items-center justify-center hover:bg-zinc-800 transition-all"
                      >
                        <FiRefreshCcw />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Editor / Preview Area */}
              <div className="flex-1 w-full overflow-hidden">
                {tab === 1 ? (
                  <Editor
                    value={code}
                    onChange={(value) => setCode(value || "")}
                    height="100%"
                    theme='vs-dark'
                    language="html"
                    options={{
                      minimap: { enabled: false },
                      fontSize: 14,
                      wordWrap: "on"
                    }}
                  />
                ) : (
                  <iframe
                    key={refreshKey}
                    srcDoc={code}
                    title="Component Preview"
                    sandbox="allow-scripts allow-modals"
                    className="w-full h-full bg-white border-0"
                  />
                )}
              </div>
            </>
          )
        }
      </div>
    </div>

    {/* Fullscreen Preview Modal */}
    {isNewTabOpen && (
      <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col">
        <div className="bg-[#17171C] h-[55px] px-6 flex items-center justify-between border-b border-zinc-800">
          <p className="font-bold text-white">Fullscreen Preview</p>
          <button
            onClick={() => setIsNewTabOpen(false)}
            className="w-9 h-9 rounded-lg border border-zinc-700 flex items-center justify-center hover:bg-zinc-800 text-white"
          >
            <IoCloseSharp size={20} />
          </button>
        </div>
        <iframe
          srcDoc={code}
          title="Fullscreen Component Preview"
          sandbox="allow-scripts allow-modals"
          className="w-full flex-1 bg-white border-0"
        />
      </div>
      

    )}
  </>
)
}
export default Index
