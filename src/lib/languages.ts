import type { Extension } from '@codemirror/state';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { sql } from '@codemirror/lang-sql';
import { markdown } from '@codemirror/lang-markdown';
import { json } from '@codemirror/lang-json';
import { rust } from '@codemirror/lang-rust';
import { go } from '@codemirror/lang-go';

export type LanguageId =
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'webgpu'
  | 'sql'
  | 'html'
  | 'css'
  | 'cpp'
  | 'java'
  | 'markdown'
  | 'json'
  | 'rust'
  | 'go'
  | 'plaintext';

export interface LanguageMeta {
  id: LanguageId;
  label: string;
  extension: string;
  runnable: boolean;
  starter: string;
}

export const LANGUAGES: LanguageMeta[] = [
  {
    id: 'python',
    label: 'Python',
    extension: 'py',
    runnable: true,
    starter: `# Welcome to CodeWithMe!
# Share this room link or QR code with students & peers.

def greet(name: str) -> str:
    return f"Hello, {name}! Ready to code together."

if __name__ == "__main__":
    print(greet("Class"))
`,
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    extension: 'js',
    runnable: true,
    starter: `// Welcome to CodeWithMe!
// Click "Run" to execute JavaScript directly in your browser.

function fibonacci(n) {
  const seq = [0, 1];
  for (let i = 2; i < n; i++) {
    seq.push(seq[i - 1] + seq[i - 2]);
  }
  return seq.slice(0, n);
}

console.log("Fibonacci(8):", fibonacci(8));
`,
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    extension: 'ts',
    runnable: true,
    starter: `interface Student {
  name: string;
  score: number;
}

function topStudent(students: Student[]): Student | undefined {
  return [...students].sort((a, b) => b.score - a.score)[0];
}

console.log(topStudent([{ name: "Ada", score: 98 }, { name: "Alan", score: 95 }]));
`,
  },
  {
    id: 'webgpu',
    label: 'WebGPU (WGSL)',
    extension: 'wgsl.js',
    runnable: true,
    starter: `// Real GPU compute in the browser using WebGPU + WGSL (no CUDA / no server).
if (!gpu) {
  console.warn("WebGPU is not available in this browser.");
  return;
}

const adapter = await gpu.requestAdapter();
if (!adapter) {
  console.warn("No WebGPU adapter found.");
  return;
}

const device = await adapter.requestDevice();
const input = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]);
const byteSize = input.byteLength;

const shaderCode = \`
@group(0) @binding(0) var<storage, read> inputData: array<f32>;
@group(0) @binding(1) var<storage, read_write> outputData: array<f32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i < arrayLength(&inputData)) {
    outputData[i] = inputData[i] * inputData[i];
  }
}
\`;

const inBuf = device.createBuffer({
  size: byteSize,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
});
device.queue.writeBuffer(inBuf, 0, input);

const outBuf = device.createBuffer({
  size: byteSize,
  usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
});

const readBuf = device.createBuffer({
  size: byteSize,
  usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
});

const module = device.createShaderModule({ code: shaderCode });
const pipeline = device.createComputePipeline({
  layout: "auto",
  compute: { module, entryPoint: "main" },
});

const bindGroup = device.createBindGroup({
  layout: pipeline.getBindGroupLayout(0),
  entries: [
    { binding: 0, resource: { buffer: inBuf } },
    { binding: 1, resource: { buffer: outBuf } },
  ],
});

const encoder = device.createCommandEncoder();
const pass = encoder.beginComputePass();
pass.setPipeline(pipeline);
pass.setBindGroup(0, bindGroup);
pass.dispatchWorkgroups(1);
pass.end();
encoder.copyBufferToBuffer(outBuf, 0, readBuf, 0, byteSize);
device.queue.submit([encoder.finish()]);

await readBuf.mapAsync(GPUMapMode.READ);
const result = Array.from(new Float32Array(readBuf.getMappedRange()));
readBuf.unmap();

console.log("Input :", Array.from(input));
console.log("GPU x²:", result);
`,
  },
  {
    id: 'html',
    label: 'HTML',
    extension: 'html',
    runnable: true,
    starter: `<!DOCTYPE html>
<html>
  <head>
    <style>
      body { font-family: system-ui, sans-serif; padding: 24px; background: #0f172a; color: #f8fafc; }
      .card { background: #1e293b; padding: 20px; border-radius: 12px; border: 1px solid #334155; }
      button { background: #6366f1; color: white; border: 0; padding: 8px 16px; border-radius: 8px; cursor: pointer; }
    </style>
  </head>
  <body>
    <div class="card">
      <h2>Live HTML Preview</h2>
      <p id="msg">Edit this code together and click Run!</p>
      <button onclick="document.getElementById('msg').textContent = 'Clicked at ' + new Date().toLocaleTimeString()">
        Test Interaction
      </button>
    </div>
  </body>
</html>
`,
  },
  {
    id: 'cpp',
    label: 'C / C++',
    extension: 'cpp',
    runnable: false,
    starter: `#include <iostream>
#include <vector>

int main() {
    std::vector<int> nums = {1, 2, 3, 4, 5};
    int sum = 0;
    for (int n : nums) sum += n;
    std::cout << "Sum: " << sum << std::endl;
    return 0;
}
`,
  },
  {
    id: 'java',
    label: 'Java',
    extension: 'java',
    runnable: false,
    starter: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello from CodeWithMe!");
    }
}
`,
  },
  {
    id: 'css',
    label: 'CSS',
    extension: 'css',
    runnable: false,
    starter: `:root {
  --accent: #6366f1;
}

.container {
  display: grid;
  place-items: center;
  min-height: 100vh;
}
`,
  },
  {
    id: 'sql',
    label: 'SQL',
    extension: 'sql',
    runnable: true,
    starter: `-- Runs locally via SQLite WebAssembly (sql.js, CPU)
CREATE TABLE enrollments (
  student_id INTEGER,
  full_name TEXT,
  grade REAL
);

INSERT INTO enrollments VALUES
  (1, 'Ada Lovelace', 98),
  (1, 'Ada Lovelace', 96),
  (2, 'Alan Turing', 95),
  (2, 'Alan Turing', 99),
  (3, 'Grace Hopper', 97);

SELECT student_id, full_name, ROUND(AVG(grade), 2) AS avg_grade
FROM enrollments
GROUP BY student_id, full_name
ORDER BY avg_grade DESC;
`,
  },
  {
    id: 'markdown',
    label: 'Markdown',
    extension: 'md',
    runnable: false,
    starter: `# Lecture Notes\n\n- Share this tab alongside your code files.\n- Use **@L12** in chat to jump straight to line 12.\n`,
  },
  {
    id: 'json',
    label: 'JSON',
    extension: 'json',
    runnable: false,
    starter: `{\n  "course": "CS101",\n  "collaborative": true\n}\n`,
  },
  {
    id: 'rust',
    label: 'Rust',
    extension: 'rs',
    runnable: false,
    starter: `fn main() {\n    println!("Hello, Rustaceans!");\n}\n`,
  },
  {
    id: 'go',
    label: 'Go',
    extension: 'go',
    runnable: false,
    starter: `package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello, Go!")\n}\n`,
  },
  {
    id: 'plaintext',
    label: 'Plain Text',
    extension: 'txt',
    runnable: false,
    starter: '',
  },
];

export function getLanguageMeta(id: string): LanguageMeta {
  return LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];
}

export function getLanguageExtension(id: string): Extension {
  switch (id) {
    case 'javascript':
    case 'webgpu':
      return javascript({ jsx: true });
    case 'typescript':
      return javascript({ jsx: true, typescript: true });
    case 'python':
      return python();
    case 'cpp':
      return cpp();
    case 'java':
      return java();
    case 'html':
      return html();
    case 'css':
      return css();
    case 'sql':
      return sql();
    case 'markdown':
      return markdown();
    case 'json':
      return json();
    case 'rust':
      return rust();
    case 'go':
      return go();
    default:
      return [];
  }
}

export function inferLanguageFromFilename(filename: string): LanguageId {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.wgsl.js') || lower.endsWith('.wgsl')) return 'webgpu';
  const ext = lower.split('.').pop() ?? '';
  const match = LANGUAGES.find((l) => l.extension === ext);
  if (match) return match.id;
  if (ext === 'jsx') return 'javascript';
  if (ext === 'tsx') return 'typescript';
  if (ext === 'c' || ext === 'h' || ext === 'hpp') return 'cpp';
  return 'plaintext';
}
