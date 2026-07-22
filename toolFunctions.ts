import type { Tool } from "./types-mono";

const read: Tool = {
    type: "function",
    function: {
        name: "read",
        description: "Reads the content of a file",
        parameters: {
            type: "object",
            required: ["path"],
            properties: {
                path: {
                    type: "string",
                    description: "The path to the file to read"
                },
                lines: {
                    type: "object",
                    description: "The line range to read from the file",
                    required: ["lineStart", "lineEnd"],
                    properties: {
                        lineStart: {
                            type: "number",
                            description: "The starting line number to read from (inclusive)"
                        },
                        lineEnd: {
                            type: "number",
                            description: "The ending line number to read to (exclusive)"
                        }  
                    },
                },
            },
        }
    }
};

const readFunction = async (path: string, lineStart?: number, lineEnd?: number): Promise<{content: string, error?: string}> => {
    const file = Bun.file(path);
    const exists = await file.exists();
    if (!exists) {
        return { content: "", error: `File not found: ${path}` };
    }
    const text = await Bun.file(path).text();
    if (lineStart !== undefined && lineEnd !== undefined) {
        const lines = text.split("\n");
        return { content: lines.slice(lineStart, lineEnd).join("\n") };
    }

    return { content: text };
};

const editFunction = async (
    path: string,
    content: string,
    oldContent: string,
    lineStart: number,
    lineEnd: number
): Promise<{content: string, error?: string}> => {
    const file = Bun.file(path);
    if (!await file.exists()) {
        return { content: "", error: `File not found: ${path}` };
    }

    const text = await file.text();
    const lines = text.split("\n");
    if (lineEnd > lines.length) {
        return {
            content: "",
            error: `lineEnd (${lineEnd}) exceeds the file's ${lines.length} lines`
        };
    }

    const selectedContent = lines.slice(lineStart, lineEnd).join("\n");
    if (selectedContent !== oldContent) {
        return {
            content: "",
            error: "The content in the requested line range does not match oldContent"
        };
    }

    lines.splice(lineStart, lineEnd - lineStart, content);
    await Bun.write(path, lines.join("\n"));
    return { content: `Updated ${path} lines ${lineStart} through ${lineEnd}` };
};

const dangerousCommandPatterns: Array<{ pattern: RegExp; reason: string }> = [
    {
        pattern: /\b(?:rm|rmdir|rd|del|erase|unlink|remove-item|clear-item|clear-content|shred|truncate)\b/i,
        reason: "it can delete or destroy file contents"
    },
    {
        pattern: /\b(?:format|diskpart|clear-disk|mkfs|fdisk|parted)\b/i,
        reason: "it can erase or repartition storage"
    },
    {
        pattern: /\b(?:shutdown|restart-computer|stop-computer|reboot|halt|poweroff)\b/i,
        reason: "it can stop or restart the machine"
    },
    {
        pattern: /\b(?:sudo|runas)\b/i,
        reason: "it requests elevated privileges"
    },
    {
        pattern: /\bgit\s+reset\s+--hard\b|\bgit\s+clean\b[^\r\n]*(?:-f|--force)/i,
        reason: "it can discard uncommitted Git changes"
    },
    {
        pattern: /\bdd\b[^\r\n]*(?:\bof=\/dev\/|\\\\\.\\PhysicalDrive)/i,
        reason: "it can overwrite a disk device"
    },
    {
        pattern: /\b(?:curl|wget)\b[^\r\n]*\|\s*(?:sh|bash|zsh|fish|powershell|pwsh|cmd)\b/i,
        reason: "it downloads and executes unreviewed code"
    },
    {
        pattern: /\b(?:powershell|pwsh)\b[^\r\n]*(?:-enc\b|-encodedcommand\b)/i,
        reason: "it uses an encoded PowerShell payload"
    }
];

const shellFunction = async (command: string): Promise<{content: string, error?: string}> => {
    const dangerousCommand = dangerousCommandPatterns.find(({ pattern }) => pattern.test(command));
    if (dangerousCommand) {
        return {
            content: "",
            error: `Command blocked because ${dangerousCommand.reason}: ${command}`
        };
    }

    const result = await Bun.$`${{ raw: command }}`.quiet().nothrow();
    const stdout = new TextDecoder().decode(result.stdout).trim();
    const stderr = new TextDecoder().decode(result.stderr).trim();
    if (result.exitCode !== 0) {
        return {
            content: stdout,
            error: stderr || `Command exited with code ${result.exitCode}`
        };
    }

    return { content: [stdout, stderr].filter(Boolean).join("\n") || "Command completed successfully with no output." };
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

export { read, readFunction, edit, editFunction, shell, shellFunction };
