// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Message, safeMessageImageSource } from "./Message";
import "./message.css";
import type { LiveTurnContentPart } from "../../../common/liveTurns";
import type { SelectionContextNote } from "../../../common/selectionContext";

const messageStyles = readFileSync("src/renderer/src/message/message.css", "utf8");

afterEach(() => {
  cleanup();
  delete (window as any).api;
});

describe("Message thinking", () => {
  it("removes collapsed content from layout before recovering the width", () => {
    expect(messageStyles).not.toMatch(/\.m__thinking\.is-collapsed \.m__thinking-collapse\s*\{[^}]*transition:\s*none;/);
    expect(messageStyles).not.toMatch(/\.m__thinking\.is-collapsed\s*\{[^}]*transition:\s*none;/);
    expect(messageStyles).toMatch(/\.m__thinking\.is-collapsed \.m__thinking-body\s*\{[^}]*white-space:\s*nowrap;/);
  });

  it("renders assistant thinking as a collapsed animated section separate from the answer", () => {
    const { container } = render(
      <Message
        role="assistant"
        text="Final answer"
        thinking="I should inspect the code path first."
      />,
    );

    const thinking = container.querySelector(".m__thinking");
    const collapse = thinking?.querySelector(".m__thinking-collapse");
    expect(thinking?.classList.contains("is-open")).toBe(false);
    expect(thinking?.classList.contains("is-collapsed")).toBe(true);
    expect(collapse?.classList.contains("is-collapsed")).toBe(true);
    const toggle = screen.getByRole("button", { name: "Thinking" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(thinking?.classList.contains("is-open")).toBe(true);
    expect(collapse?.classList.contains("is-collapsed")).toBe(false);
    expect(screen.getByText("Thinking")).toBeTruthy();
    expect(screen.getByText("Final answer")).toBeTruthy();
    expect(screen.getByText("I should inspect the code path first.")).toBeTruthy();
  });

  it("keeps message actions in the message flow instead of overlaying the next timeline item", () => {
    expect(messageStyles).not.toMatch(/\.m__bar\s*\{[^}]*position:\s*absolute;/);
    expect(messageStyles).not.toMatch(/\.m__bar\s*\{[^}]*display:\s*none;/);
    expect(messageStyles).toMatch(/\.m__bar\s*\{[^}]*opacity:\s*0;/);
    expect(messageStyles).toMatch(/\.m__bar\s*\{[^}]*transition:[^;]*(opacity|transform)/);

    const { container } = render(
      <Message role="assistant" text="Final answer" thinking="Internal notes" />,
    );
    const content = container.querySelector(".m__md");
    const actions = container.querySelector(".m__bar");
    expect(content && actions && Boolean(content.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it("does not expose actions for an assistant message that only contains thinking", () => {
    const { container } = render(
      <Message role="assistant" text="" thinking="Internal notes" />,
    );

    expect(container.querySelector(".m__thinking")).toBeTruthy();
    expect(container.querySelector(".m__bar")).toBeNull();
  });

  it("renders ordered live content parts without moving later thinking before text", () => {
    const parts: LiveTurnContentPart[] = [
      { partId: "text-1", kind: "text", text: "First answer", sequence: 1 },
      { partId: "thinking-2", kind: "thinking", text: "Later check", sequence: 2 },
    ];
    const { container } = render(<Message role="assistant" text="First answer" thinking="Later check" contentParts={parts} />);
    const answer = screen.getByText("First answer");
    const thinking = container.querySelector(".m__thinking");
    expect(answer.compareDocumentPosition(thinking as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("Message images", () => {
  it("renders HTTPS Markdown images without referrer leakage", () => {
    render(<Message role="assistant" text="![Architecture](https://images.example.com/diagram.png)" />);

    const image = screen.getByRole("img", { name: "Architecture" });
    expect(image.getAttribute("src")).toBe("https://images.example.com/diagram.png");
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(image.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("allows bounded raster data images and rejects unsafe image sources", () => {
    expect(safeMessageImageSource("data:image/png;base64,aGVsbG8=")).toBe("data:image/png;base64,aGVsbG8=");
    expect(safeMessageImageSource("javascript:alert(1)")).toBeUndefined();
    expect(safeMessageImageSource("http://example.com/tracker.png")).toBeUndefined();
    expect(safeMessageImageSource("data:image/svg+xml;base64,PHN2Zz4=")).toBeUndefined();
  });

  it("keeps persisted assistant image content visible", () => {
    render(<Message role="assistant" text="Image result" images={[{ mimeType: "image/png", data: "aGVsbG8=" }]} />);
    const image = document.querySelector(".m__images img");
    expect(image?.getAttribute("src")).toBe("data:image/png;base64,aGVsbG8=");
  });
});

describe("Message structured parts", () => {
  it("renders every supported part in order and copies the actual text parts", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const parts = [
      { id: "done", type: "text" as const, text: "Done ", status: "complete" as const },
      { id: "live", type: "text" as const, text: "Live", status: "running" as const },
      { id: "image", type: "image" as const, source: { type: "base64" as const, mimeType: "image/png", data: "aGVsbG8=" }, alt: "Part image" },
      { id: "file", type: "file" as const, name: "report.pdf" },
      { id: "source", type: "source" as const, url: "https://example.com/source", title: "Source title" },
      { id: "tool", type: "tool-call" as const, toolCallId: "call-1", toolName: "read", state: "output-available" as const, input: { path: "a.txt" }, output: "ok" },
    ];
    const { container } = render(<Message role="assistant" text="" parts={parts} streaming />);
    expect(screen.getByRole("img", { name: "Part image" })).toBeTruthy();
    expect(screen.getByText("report.pdf")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Source title" }).getAttribute("href")).toBe("https://example.com/source");
    expect(screen.getByText(/read · output-available/)).toBeTruthy();
    expect(container.querySelectorAll('[style*="--streamdown-caret"]')).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "复制" }));
    await act(async () => undefined);
    expect(writeText).toHaveBeenCalledWith("Done Live");
    expect(screen.getByRole("button", { name: "已复制" })).toBeTruthy();
  });

  it("applies compact code height and rejects unsafe persisted image types", () => {
    const { container } = render(<Message role="assistant" text={'```ts\nconst x = 1;\n```'} density="compact" images={[{ mimeType: "image/svg+xml", data: "PHN2Zz4=" }]} />);
    expect(container.querySelector('[data-streamdown="code-block-body"]')?.getAttribute("style")).toContain("max-height: 240px");
    expect(screen.queryByRole("img", { name: "Image 1" })).toBeNull();
    expect(screen.getByText("Image 1")).toBeTruthy();
  });
});

describe("Message math", () => {
  it("renders a compact equation from a mistaken text fence with a source disclosure", () => {
    const { container } = render(<Message role="assistant" text={"```text\nL(x)=0\n```"} />);

    expect(container.querySelectorAll(".katex-display").length, container.innerHTML).toBe(1);
    expect(container.querySelector(".m__repaired-math details summary")?.textContent).toBe("查看源码");
    expect(container.querySelector(".m__repaired-math details code")?.textContent).toBe("L(x)=0");
  });

  it("does not guess text-fence math while the message is still streaming", () => {
    const { container } = render(<Message role="assistant" text={"```text\nL(x)=0\n```"} streaming />);
    expect(container.querySelector(".m__repaired-math")).toBeNull();
    expect(container.querySelector('[data-streamdown="code-block"]')).toBeTruthy();
  });

  it("renders single-dollar inline math inside an ordered-list item", () => {
    const { container } = render(<Message role="assistant" text={"2. 为什么结果写成 $4x^2+y^2$"} />);

    expect(container.querySelectorAll(".katex").length).toBe(1);
    expect(container.querySelector(".katex-display")).toBeNull();
    expect(container.textContent).toContain("为什么结果写成");
  });

  it("renders explicit display LaTeX without treating prose parentheses as math", () => {
    const text = [
      String.raw`\[A=\begin{bmatrix}a&b\\c&d\end{bmatrix}\]`,
      "当 (A) 为对称矩阵时，即 (b=c)，有",
      String.raw`\[x^\top A x=a x_1^2+2b x_1x_2+d x_2^2\]`,
    ].join("\n\n");
    const { container } = render(<Message role="assistant" text={text} />);

    expect(container.querySelectorAll(".katex-display").length).toBe(2);
    expect(container.querySelectorAll(".katex").length).toBe(2);
    expect(container.textContent).toContain("当 (A) 为对称矩阵时，即 (b=c)，有");
  });

  it("renders left/right grouping without corrupting parentheses into delimiters", () => {
    const text = "\\[x^\\mathrm{T}Ax=x^\\mathrm{T}\\left(\\frac{A+A^\\mathrm{T}}{2}\\right)x.\\]";
    const { container } = render(<Message role="assistant" text={text} />);

    expect(container.querySelectorAll(".katex-display").length).toBe(1);
    expect(container.querySelector(".katex-error")).toBeNull();
  });

  it("renders the reported advanced formula set", () => {
    const formulas = [
      String.raw`\\left(\\frac{a+b}{c+d}\\right)^2`,
      String.raw`x^\\top\\left(\\frac{A+A^\\top}{2}\\right)x`,
      String.raw`\\left[1+\\left(\\frac{x}{a}\\right)^2\\right]^{-1}`,
      String.raw`\\operatorname{tr}(A)=\\sum_{i=1}^{n}a_{ii}`,
      String.raw`\\det(AB)=\\det(A)\\det(B)`,
      String.raw`\\operatorname{rank}(A)\\leq\\min(m,n)`,
      String.raw`\\ker(A)=\\{x\\in\\mathbb{R}^n:Ax=0\\}`,
      String.raw`\\mathbb{R}^n=\\ker(A)\\oplus\\operatorname{im}(A^\\top)`,
      String.raw`\\lim_{n\\to\\infty}\\left(1+\\frac{1}{n}\\right)^n=e`,
      String.raw`\\frac{d}{dx}f(g(x))=f'(g(x))g'(x)`,
      String.raw`\\nabla f(x)=\\begin{bmatrix}\\frac{\\partial f}{\\partial x_1}\\\\\\vdots\\\\\\frac{\\partial f}{\\partial x_n}\\end{bmatrix}`,
      String.raw`\\nabla^2f(x)=\\begin{bmatrix}\\frac{\\partial^2f}{\\partial x_1^2}&\\frac{\\partial^2f}{\\partial x_1\\partial x_2}\\\\\\frac{\\partial^2f}{\\partial x_2\\partial x_1}&\\frac{\\partial^2f}{\\partial x_2^2}\\end{bmatrix}`,
      String.raw`\\int_a^b f(x)\\,dx`,
      String.raw`P(A\\mid B)=\\frac{P(A\\cap B)}{P(B)}`,
      String.raw`P(A\\cup B)=P(A)+P(B)-P(A\\cap B)`,
      String.raw`P(A)=\\sum_iP(A\\mid B_i)P(B_i)`,
      String.raw`P(B_j\\mid A)=\\frac{P(A\\mid B_j)P(B_j)}{\\sum_iP(A\\mid B_i)P(B_i)}`,
      String.raw`\\mathbb{E}[X]=\\sum_xxP(X=x)`,
      String.raw`\\operatorname{Var}(X)=\\mathbb{E}[X^2]-\\mathbb{E}[X]^2`,
      String.raw`\\operatorname{Cov}(X,Y)=\\mathbb{E}[(X-\\mathbb{E}X)(Y-\\mathbb{E}Y)]`,
      String.raw`f(x)=\\frac{1}{\\sqrt{2\\pi\\sigma^2}}\\exp\\left(-\\frac{(x-\\mu)^2}{2\\sigma^2}\\right)`,
      String.raw`X\\sim\\mathcal{N}(\\mu,\\sigma^2)`,
      String.raw`(A\\cup B)^c=A^c\\cap B^c`,
      String.raw`f(x)=\\begin{cases}x^2,&x\\geq0,\\\\-x,&x<0.\\end{cases}`,
      String.raw`\\mathcal{F}\\{f\\}(\\omega)=\\int_{-\\infty}^{\\infty}f(t)e^{-i\\omega t}\\,dt`,
    ];
    const delimiter = "\\";
    formulas.map((formula) => formula.split("\\\\").join("\\")).forEach((formula, index) => {
      const text = `${delimiter}[${formula}${delimiter}]`;
      const { container, unmount } = render(<Message role="assistant" text={text} />);
      expect(container.querySelectorAll(".katex-display").length, `formula ${index + 1}: ${formula}`).toBe(1);
      expect(container.querySelector(".katex-error"), `formula ${index + 1}: ${formula}`).toBeNull();
      unmount();
    });
  });

  it("uses Streamdown to tolerate incomplete streaming math and code fences", () => {
    const { container, rerender } = render(<Message role="assistant" text={"Result: $$\n\\frac{1}{"} streaming />);
    expect(container.querySelector(".katex-error")).toBeNull();

    rerender(<Message role="assistant" text={"\`\`\`ts\nconst value = 1"} streaming />);
    expect(container.querySelector("pre, code")).toBeTruthy();
  });

  it("does not expose unsafe javascript links", () => {
    render(<Message role="assistant" text={"[unsafe](javascript:alert(1))"} />);
    expect(screen.queryByRole("link", { name: "unsafe" })).toBeNull();
  });
});

describe("Message interactive charts", () => {
  it("renders a safe chart fence and updates its frame from the keyboard-operable slider", () => {
    const chart = {
      version: 1,
      type: "line",
      title: "Forecast",
      xAxis: { categories: ["A", "B"] },
      series: [{ name: "Series", data: [1, 2] }],
      controls: [{ id: "year", label: "Year", min: 2023, max: 2024, step: 1, value: 2023 }],
      frames: [
        { values: { year: 2023 }, series: [{ name: "Series", data: [1, 2] }] },
        { values: { year: 2024 }, series: [{ name: "Series", data: [7, 9] }] },
      ],
    };
    const text = `Before\n\n\`\`\`chart\n${JSON.stringify(chart)}\n\`\`\`\n\nAfter`;
    const { container } = render(<Message role="assistant" text={text} />);

    expect(screen.getByRole("figure", { name: "Forecast" })).toBeTruthy();
    expect(screen.getByText("Before")).toBeTruthy();
    expect(screen.getByText("After")).toBeTruthy();
    expect(container.textContent).toContain("Series · A: 1");

    const slider = screen.getByRole("slider", { name: "Year" });
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider.getAttribute("aria-valuenow")).toBe("2024");
    expect(container.textContent).toContain("Series · A: 7");
  });

  it("keeps invalid chart JSON as a code block", () => {
    const { container } = render(<Message role="assistant" text={"```chart\n{not-json}\n```"} />);
    expect(container.querySelector(".m__chart")).toBeNull();
    expect(container.querySelector("pre, code")).toBeTruthy();
  });
});

describe("Message error", () => {
  it("uses the shared JARVIS button style for retry", () => {
    const onRetry = vi.fn();
    render(<Message role="error" text="API request failed" onRetry={onRetry} />);

    const retry = screen.getByRole("button", { name: "重试" });
    expect(retry.className).toContain("rounded-Jarvis-md");
    expect(retry.className).toContain("border-Jarvis-border-strong");
    expect(retry.className).toContain("bg-Jarvis-surface");
    expect(retry.className).toContain("text-Jarvis-text");
    expect(retry.querySelector("svg")).toBeTruthy();

    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("Message checkpoint timeline item", () => {
  it("renders checkpoint metadata as a default-collapsed timeline item", () => {
    const { container } = render(
      <Message
        role="checkpoint"
        text="## Goal\nRaw checkpoint summary should stay out of the collapsed timeline."
        checkpoint={{
          id: "cp-1",
          kind: "context",
          reason: "threshold",
          createdAt: 1_723_000_000_000,
          coverage: { fromSeq: 0, toSeq: 8 },
          retainedTail: { fromSeq: 9, toSeq: 12 },
          diagnostics: {
            before: { tokens: 14_000, exact: false },
            after: { tokens: 4_200, exact: true },
          },
          summaryUsage: { inputTokens: 800, outputTokens: 120, totalTokens: 920, exact: false },
        }}
      />,
    );

    const details = container.querySelector("details.m__checkpoint");
    expect(details?.hasAttribute("open")).toBe(false);
    expect(screen.getByText("Context checkpoint")).toBeTruthy();
    expect(screen.getByText("threshold")).toBeTruthy();
    expect(screen.getByText("covers 0..8")).toBeTruthy();
    expect(screen.getByText("tail 9..12")).toBeTruthy();
    expect(screen.getByText("~14000 -> 4200 tokens")).toBeTruthy();
  });

  it("shows bounded summary and explicitly labels estimated budget details", () => {
    const longSummary = `## Goal\n${"summary ".repeat(700)}`;
    const { container } = render(
      <Message
        role="checkpoint"
        text={longSummary}
        checkpoint={{
          id: "cp-1",
          kind: "context",
          reason: "manual",
          createdAt: 1_723_000_000_000,
          coverage: { fromSeq: 2, toSeq: 18 },
          retainedTail: { fromSeq: 19, toSeq: 21 },
          diagnostics: {
            before: { tokens: 22_000, exact: false },
            after: { tokens: 5_100, exact: false },
          },
          summaryUsage: { inputTokens: 1_100, outputTokens: 300, totalTokens: 1_400, exact: false },
        }}
      />,
    );

    expect(container.querySelector("details.m__checkpoint")?.hasAttribute("open")).toBe(true);
    expect(screen.getByText("Projected context budget")).toBeTruthy();
    expect(screen.getByText("estimated before: 22000 tokens")).toBeTruthy();
    expect(screen.getByText("estimated after: 5100 tokens")).toBeTruthy();
    expect(screen.getByText("estimated summary request cost: 1400 tokens")).toBeTruthy();
    expect(screen.getByText(/\[summary truncated\]/)).toBeTruthy();
    expect(screen.queryByText(/User:/)).toBeNull();
  });
});

describe("Message branching", () => {
  it("does not offer branching from a user message", () => {
    render(<Message role="user" text="Question" sourceSeq={3} onBranch={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "分支" })).toBeNull();
  });

  it("offers the two branch destinations from the message action bar", () => {
    const onBranch = vi.fn();
    render(
      <Message
        role="assistant"
        text="A useful answer"
        sourceSeq={3}
        onBranch={onBranch}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "分支" }));

    expect(screen.getByRole("dialog", { name: "从这里创建聊天分支" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "在当前窗口开启分支" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "在画布中开启分支" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "在画布中开启分支" }));
    expect(onBranch).toHaveBeenCalledWith("canvas-node", 3);
  });

  it("prevents duplicate branch requests while the first one is pending", async () => {
    let resolve: (() => void) | undefined;
    const onBranch = vi.fn(() => new Promise<void>((done) => { resolve = done; }));
    render(<Message role="assistant" text="Answer" sourceSeq={1} onBranch={onBranch} />);

    fireEvent.click(screen.getByRole("button", { name: "分支" }));
    const option = screen.getByRole("button", { name: "在画布中开启分支" });
    fireEvent.click(option);
    fireEvent.click(option);
    expect(onBranch).toHaveBeenCalledOnce();
    expect((option as HTMLButtonElement).disabled).toBe(true);

    await act(async () => resolve?.());
  });
});

describe("Message edit mode", () => {
  it("keeps the editor as one field with actions anchored in its lower-right corner", () => {
    const onEditResend = vi.fn();
    const { container } = render(
      <Message role="user" text="Original question" canEdit onEditResend={onEditResend} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "编辑重发" }));

    const editor = container.querySelector(".m__edit");
    const textarea = screen.getByRole("textbox");
    const actions = container.querySelector(".m__edit-actions");
    expect(container.querySelector(".m--editing")).toBeTruthy();
    expect(editor?.className).toContain("rounded-Jarvis-md");
    expect(editor?.className).toContain("bg-Jarvis-surface-2");
    expect(container.querySelector(".m__edit-label")).toBeNull();
    expect(editor?.contains(textarea)).toBe(true);
    expect(editor?.contains(actions)).toBe(true);
    expect(container.querySelector(".m__bar")).toBeNull();
    expect(screen.getByRole("button", { name: "取消" }).className).toContain("border-Jarvis-border-strong");
    expect(screen.getByRole("button", { name: "重发" }).className).toContain("bg-Jarvis-accent");
  });

  it("resends from the documented keyboard shortcut", () => {
    const onEditResend = vi.fn();
    render(<Message role="user" text="Original question" canEdit onEditResend={onEditResend} />);

    fireEvent.click(screen.getByRole("button", { name: "编辑重发" }));
    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, { target: { value: "Updated question" } });
    fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });

    expect(onEditResend).toHaveBeenCalledWith("Updated question");
  });
});

describe("Message file references", () => {
  it("keeps HTTP links on the external browser path", () => {
    render(<Message role="assistant" text="[OpenAI](https://openai.com)" />);

    const link = screen.getByRole("link", { name: "OpenAI" });
    expect(link.getAttribute("href")).toBe("https://openai.com/");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noreferrer");
  });

  it("leaves unregistered filenames as selectable assistant text", () => {
    render(<Message role="assistant" text="missing-report.pdf" />);

    expect(screen.queryByRole("link", { name: "missing-report.pdf" })).toBeNull();
    expect(screen.getByText("missing-report.pdf")).toBeTruthy();
  });

  it("shows the selected file and its project path on the sent message", () => {
    const { container } = render(
      <Message
        role="user"
        text="请总结这个文件"
        fileMentions={[{ root: "project:0", path: "src/common/titleDefaults.ts" }]}
      />,
    );

    expect(screen.getByText("@titleDefaults.ts")).toBeTruthy();
    expect(screen.getByText("src/common/titleDefaults.ts")).toBeTruthy();
    expect(container.querySelector(".m__file-mentions")).toBeTruthy();
  });

  it("opens a registered generated file when its filename link is clicked", async () => {
    const action = vi.fn(async () => ({ ok: true }));
    window.api = { artifacts: { action } } as any;
    render(
      <Message
        role="assistant"
        text="已创建 hello-world.docx。"
        artifacts={[{
          id: "artifact_12345678",
          name: "hello-world.docx",
          displayPath: "/tmp/hello-world.docx",
          kind: "document",
          operation: "created",
          status: "available",
        }]}
      />,
    );

    fireEvent.click(screen.getByRole("link", { name: "hello-world.docx" }));
    await act(async () => undefined);
    expect(action).toHaveBeenCalledWith({ id: "artifact_12345678", action: "open" });
    expect(screen.getByRole("link", { name: "hello-world.docx" }).className).toContain("nodrag");
    expect(screen.getByLabelText("Generated files").className).toContain("nodrag");
  });

  it("groups generated files into one aggregate panel", () => {
    const artifacts = ["title.html", "card.html", "build.js", "hello-world-test.pptx"].map((name, index) => ({
      id: `artifact_${index}`,
      name,
      displayPath: `pptx-test/${name}`,
      kind: "document" as const,
      operation: "created" as const,
      status: "available" as const,
    }));
    const { container } = render(<Message role="assistant" text="已完成文件生成。" artifacts={artifacts} />);

    expect(container.querySelectorAll(".m__artifacts")).toHaveLength(1);
    expect(container.querySelectorAll(".m__artifact")).toHaveLength(4);
    expect(screen.getByLabelText("Generated files")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Preview file in JARVIS" })).toBeNull();
  });

  it("collapses long generated file lists and expands them on demand", () => {
    const artifacts = Array.from({ length: 7 }, (_, index) => ({
      id: `artifact_${index}`,
      name: `file-${index}.txt`,
      displayPath: `output/file-${index}.txt`,
      kind: "text" as const,
      operation: "created" as const,
      status: "available" as const,
    }));
    const { container } = render(<Message role="assistant" text="已完成文件生成。" artifacts={artifacts} />);

    expect(container.querySelectorAll(".m__artifact:not([hidden])")).toHaveLength(5);
    const toggle = screen.getByRole("button", { name: "Expand generated files" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(toggle);

    expect(container.querySelectorAll(".m__artifact:not([hidden])")).toHaveLength(7);
    expect(screen.getByRole("button", { name: "Collapse generated files" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("opens a registered generated file when the assistant wraps its path in inline code", async () => {
    const action = vi.fn(async () => ({ ok: true }));
    window.api = { artifacts: { action } } as any;
    render(
      <Message
        role="assistant"
        text="文件：`pptx-test/hello-world-test.pptx`"
        artifacts={[{
          id: "artifact_12345678",
          name: "hello-world-test.pptx",
          displayPath: "pptx-test/hello-world-test.pptx",
          kind: "document",
          operation: "created",
          status: "available",
          project: { projectId: "project-1", root: "project:0", path: "pptx-test/hello-world-test.pptx" },
        }]}
      />,
    );

    const link = screen.getByRole("link", { name: "pptx-test/hello-world-test.pptx" });
    fireEvent.click(link);
    await act(async () => undefined);
    expect(action).toHaveBeenCalledWith({ id: "artifact_12345678", action: "open" });
  });

  it("copies the canonical display path from the secondary action", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    window.api = { artifacts: { action: vi.fn(async () => ({ ok: true })) } } as any;
    render(
      <Message
        role="assistant"
        text="已创建 report.pdf。"
        artifacts={[{
          id: "artifact_12345678",
          name: "report.pdf",
          displayPath: "/tmp/report.pdf",
          kind: "document",
          operation: "created",
          status: "available",
        }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy file path" }));
    await act(async () => undefined);
    expect(writeText).toHaveBeenCalledWith("/tmp/report.pdf");
  });
});

describe("Message selection notes", () => {
  it("shows selected text and its annotation when sent without a typed prompt", () => {
    const notes: SelectionContextNote[] = [{ id: "note-1", text: "被选中的原文", annotation: "重点关注这个定义" }];

    const { container } = render(<Message role="user" text="" selectionNotes={notes} />);

    expect(screen.getByText("被选中的原文")).toBeTruthy();
    expect(screen.getByText("重点关注这个定义")).toBeTruthy();
    expect(container.querySelector(".m__selection-notes")).toBeTruthy();
  });
});


describe("artifact opening regressions", () => {
  const artifact = { id: "artifact_12345678", name: "report.md", displayPath: "/tmp/report.md", kind: "text" as const, operation: "created" as const, status: "available" as const };

  it.each(["[查看文件](/tmp/report.md)", "[查看文件](file:///tmp/report.md)", "[查看文件](report.md)", "[查看文件](</tmp/report.md>)"])("routes registered Markdown links through IPC: %s", async (text) => {
    const action = vi.fn(async () => ({ ok: true }));
    window.api = { artifacts: { action } } as any;
    render(<Message role="assistant" text={text} artifacts={[artifact]} />);
    fireEvent.click(screen.getByRole("link", { name: "查看文件" }));
    await act(async () => undefined);
    expect(action).toHaveBeenCalledWith({ id: artifact.id, action: "open" });
  });

  it("does not rewrite external links or match a different absolute path by basename", () => {
    render(<Message role="assistant" text={"[remote](https://example.com/report.md) `" + "/other/report.md" + "`"} artifacts={[artifact]} />);
    expect(screen.getByRole("link", { name: "remote" }).getAttribute("href")).toBe("https://example.com/report.md");
    expect(screen.queryByRole("link", { name: "/other/report.md" })).toBeNull();
  });

  it("does not guess between duplicate filenames", () => {
    render(<Message role="assistant" text="report.md" artifacts={[artifact, { ...artifact, id: "artifact_abcdefgh", displayPath: "/other/report.md" }]} />);
    expect(screen.queryByRole("link", { name: "report.md" })).toBeNull();
  });

  it("shows IPC failures instead of leaving a rejected promise", async () => {
    window.api = { artifacts: { action: vi.fn(async () => { throw new Error("bridge disconnected"); }) } } as any;
    render(<Message role="assistant" text="report.md" artifacts={[artifact]} />);
    fireEvent.click(screen.getByRole("link", { name: "report.md" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "bridge disconnected");
  });
});


it("reports an unavailable artifact bridge", async () => {
  render(<Message role="assistant" text="[file](Jarvis-file://artifact/artifact_12345678)" />);
  fireEvent.click(screen.getByRole("link", { name: "file" }));
  expect(await screen.findByRole("status")).toHaveProperty("textContent", "文件打开服务不可用，请重新启动 JARVIS。");
});

it("opens an encoded local link with spaces and parentheses", async () => {
  const action = vi.fn(async () => ({ ok: true }));
  window.api = { artifacts: { action } } as any;
  render(<Message role="assistant" text="[查看](file:///tmp/my%20report%20%28final%29.md)" artifacts={[{ id: "artifact_12345678", name: "my report (final).md", displayPath: "/tmp/my report (final).md", kind: "text", operation: "created", status: "available" }]} />);
  fireEvent.click(screen.getByRole("link", { name: "查看" }));
  await act(async () => undefined);
  expect(action).toHaveBeenCalledWith({ id: "artifact_12345678", action: "open" });
});

it.each(["text", "image"] as const)("prefers Files for project %s artifacts from links and cards", async (kind) => {
  const project = { projectId: "project-1", root: "project:0", path: "HiNeo.md" };
  const action = vi.fn(async () => ({ ok: true, preview: project }));
  const onPreview = vi.fn();
  window.api = { artifacts: { action } } as any;
  window.addEventListener("Jarvis:preview-file", onPreview);
  try {
    render(<Message role="assistant" text="`HiNeo.md`" artifacts={[{ id: "artifact_12345678", name: "HiNeo.md", displayPath: "/project/HiNeo.md", kind, operation: "created", status: "available", project }]} />);
    fireEvent.click(screen.getByRole("link", { name: "HiNeo.md" }));
    await act(async () => undefined);
    expect(action).toHaveBeenLastCalledWith({ id: "artifact_12345678", action: "preview" });
    expect(onPreview.mock.calls[0][0].detail).toEqual(project);
    fireEvent.click(screen.getByRole("link", { name: "HiNeo.md" }), { ctrlKey: true, button: 0 });
    await act(async () => undefined);
    expect(action).toHaveBeenLastCalledWith({ id: "artifact_12345678", action: "open" });
    fireEvent.click(screen.getByRole("button", { name: "HiNeo.md HiNeo.md" }));
    await act(async () => undefined);
    expect(action).toHaveBeenLastCalledWith({ id: "artifact_12345678", action: "preview" });
    fireEvent.click(screen.getByRole("button", { name: "HiNeo.md HiNeo.md" }), { ctrlKey: true, button: 0 });
    await act(async () => undefined);
    expect(action).toHaveBeenLastCalledWith({ id: "artifact_12345678", action: "open" });
    fireEvent.click(screen.getByRole("button", { name: "Reveal file in folder" }));
    await act(async () => undefined);
    expect(action).toHaveBeenLastCalledWith({ id: "artifact_12345678", action: "reveal" });
  } finally {
    window.removeEventListener("Jarvis:preview-file", onPreview);
  }
});
