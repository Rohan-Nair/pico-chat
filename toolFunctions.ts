import type { ToolFunction , Tool} from "./types-mono";

const read: Tool = {
    type: "function",
    function: {
        name: "read",
        description: "Reads the content of a file",
        parameters: {
            type: "object",
            properties: {
                path: {
                    type: "string",
                    description: "The path to the file to read"
                },
                lineStart: {
                    type: "number",
                    description: "The starting line number to read from (inclusive)"
                },
                lineEnd: {
                    type: "number",
                    description: "The ending line number to read to (exclusive)"
                }
            },
            required: ["path"]
        },
    }
};

const readFunction = async (path: string, lineStart?: number, lineEnd?: number) => {
    const text = await Bun.file(path).text();
    if (lineStart !== undefined && lineEnd !== undefined) {
        const lines = text.split("\n");
        return lines.slice(lineStart, lineEnd).join("\n");
    }

    return text;
};

const edit: Tool= {
    type: "function", 
    function: {
        name: "edit",
        description: "Edits the content of a file",
        parameters: {
            type: "object",
            properties: {
                path: {
                    type: "string",
                    description: "The path to the file to edit"
                },
                content: {
                    type: "string",
                    description: "The new content to write to the file"
                },
                oldContent: {
                    type: "string",
                    description: "The old content to replace in the file"
                },
                lineStart: {
                    type: "number",
                    description: "The starting line number to edit from (inclusive)"
                },
                lineEnd: {
                    type: "number",
                    description: "The ending line number to edit to (exclusive)"
                }
            },
            required: ["path", "content", "oldContent", "lineStart", "lineEnd"]
        },
    }
};

const shell: Tool = {
    type: "function",
    function: {
        name: "shell",
        description: "Executes a shell command",
        parameters: {
            type: "object",
            properties: {
                command: {
                    type: "string",
                    description: "The shell command to execute"
                }
            },
            required: ["command"]
        },
    }
};

export { read, readFunction, edit, shell };