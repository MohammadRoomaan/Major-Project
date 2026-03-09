import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Code,
  Clock,
  TrendingUp,
  Copy,
  Check,
  ChevronRight,
  ChevronDown,
  Zap,
  AlertTriangle,
} from "lucide-react";

const ExplanationSection = ({
  approaches,
  activeApproach,
  setActiveApproach,
}) => {
  // 🛡️ HARD GUARD — PREVENT BLACK SCREEN
  if (!approaches || !Array.isArray(approaches) || approaches.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-[#e6ddd6]">
        No solution approaches generated yet.
      </div>
    );
  }

  const [copiedCode, setCopiedCode] = useState(false);
  const [expandedSections, setExpandedSections] = useState({
    complexity: true,
    prosCons: true,
  });
  const [activeLanguage, setActiveLanguage] = useState("javaCode");

  // 🛡️ SAFE CURRENT APPROACH
  const currentApproach = approaches[activeApproach] || approaches[0];

  const copyCode = () => {
    const codeToCopy =
      currentApproach.code?.[activeLanguage] || "Code not available";
    navigator.clipboard.writeText(codeToCopy);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const toggleSection = (section) => {
    setExpandedSections((prev) => ({
      ...prev,
      [section]: !prev[section],
    }));
  };

  return (
    <div className="bg-[#8B7355] rounded-xl border border-[#2C2522] overflow-hidden shadow-xl h-full flex flex-col">
      {/* HEADER */}
      <div className="border-b border-[#2C2522] p-4 bg-[#8B7355] flex-shrink-0">
        <h2 className="text-xl font-semibold mb-4 text-[#e6ddd6]">
          Solution Approaches
        </h2>

        <div className="flex flex-wrap gap-2">
          {(approaches || []).map((approach, index) => (
            <motion.button
              key={index}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setActiveApproach(index)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeApproach === index
                  ? "bg-[#2C2522] text-[#e6ddd6]"
                  : "bg-[#6B574A] text-[#e6ddd6]"
              }`}
            >
              {approach.title || `Approach ${index + 1}`}
            </motion.button>
          ))}
        </div>
      </div>

      {/* CONTENT */}
      <div className="p-6 overflow-y-auto bg-[#C4B5A5] flex-1">
        <h3 className="text-lg font-semibold mb-3 text-[#2C2522]">
          {currentApproach.title || "Approach"}
        </h3>

        <p className="text-[#2C2522] mb-4">
          {currentApproach.description || "No description available."}
        </p>

        {/* COMPLEXITY */}
        <div className="mb-4">
          <button
            onClick={() => toggleSection("complexity")}
            className="flex items-center gap-2 w-full text-left mb-2 text-[#2C2522]"
          >
            {expandedSections.complexity ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
            <span className="font-medium">Complexity Analysis</span>
          </button>

          <AnimatePresence>
            {expandedSections.complexity && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
              >
                <div className="flex gap-4 mb-6">
                  <div className="flex items-center gap-2 bg-[#4A7B5A]/20 px-3 py-2 rounded-lg border border-[#4A7B5A]">
                    <Clock className="w-4 h-4 text-[#4A7B5A]" />
                    <span>{currentApproach.timeComplexity || "N/A"}</span>
                  </div>
                  <div className="flex items-center gap-2 bg-[#7B4A4A]/20 px-3 py-2 rounded-lg border border-[#7B4A4A]">
                    <TrendingUp className="w-4 h-4 text-[#7B4A4A]" />
                    <span>{currentApproach.spaceComplexity || "N/A"}</span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* PROS & CONS */}
        <div className="mb-6">
          <button
            onClick={() => toggleSection("prosCons")}
            className="flex items-center gap-2 w-full text-left mb-2 text-[#2C2522]"
          >
            {expandedSections.prosCons ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
            <span className="font-medium">Advantages & Limitations</span>
          </button>

          <AnimatePresence>
            {expandedSections.prosCons && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
              >
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-[#4A7B5A]/20 p-3 rounded-lg border border-[#4A7B5A]">
                    <h4 className="font-medium text-[#4A7B5A] mb-2">
                      <Zap className="inline w-4 h-4" /> Pros
                    </h4>
                    <ul className="text-sm">
                      {(currentApproach.pros || []).map((pro, i) => (
                        <li key={i}>✓ {pro}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="bg-[#7B4A4A]/20 p-3 rounded-lg border border-[#7B4A4A]">
                    <h4 className="font-medium text-[#7B4A4A] mb-2">
                      <AlertTriangle className="inline w-4 h-4" /> Cons
                    </h4>
                    <ul className="text-sm">
                      {(currentApproach.cons || []).map((con, i) => (
                        <li key={i}>✗ {con}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* CODE */}
        <div className="bg-[#2C2522] rounded-lg overflow-hidden">
          <div className="flex justify-between items-center bg-[#6B574A] px-4 py-2">
            <div className="flex gap-1">
              {["javaCode", "pythonCode", "cppCode", "jsCode"].map((lang) => (
                <button
                  key={lang}
                  onClick={() => setActiveLanguage(lang)}
                  className={`px-3 py-1 rounded ${
                    activeLanguage === lang
                      ? "bg-[#2C2522] text-white"
                      : "text-white/70"
                  }`}
                >
                  {lang.replace("Code", "")}
                </button>
              ))}
            </div>

            <button onClick={copyCode} className="text-white flex gap-2">
              {copiedCode ? <Check /> : <Copy />}
            </button>
          </div>

          <pre className="p-4 text-white text-sm overflow-auto">
            <code>
              {currentApproach.code?.[activeLanguage] ||
                "// Code not available"}
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
};

export default ExplanationSection;
