import type { AgentConfig, Message, OllamaChunk, ToolCall, ToolResponse } from "./types-mono";
import { ollama_url } from "./types-mono";
import { editFunction, readFunction, shellFunction } from "./toolFunctions";

async function processToolCall(toolName: string, argumentList: ToolCall["function"]["arguments"]): Promise<ToolResponse> {
    // Implement the tool call logic here
    try {
        switch (toolName) {
            case "read":
                process.stdout.write("Tool call: read\n");
                const path = argumentList["path"];
                if (typeof path !== "string" || path.trim() === "") {
                    const toolResponse: ToolResponse = {
                        name: toolName,
                        content: "",
                        error: "path must be a non-empty string"
                    };
                    return toolResponse;
                }
                const linesArgument: unknown = argumentList["lines"];
                let lineStart: number | undefined;
                let lineEnd: number | undefined;

                if (linesArgument !== undefined) {
                    if (
                        typeof linesArgument !== "object" ||
                        linesArgument === null ||
                        Array.isArray(linesArgument)
                    ) {
                        const toolResponse: ToolResponse = {
                            name: toolName,
                            content: "",
                            error: "lines must be an object with lineStart and lineEnd properties"
                        };
                        return toolResponse;
                    }

                    const range = linesArgument as {
                        lineStart?: unknown;
                        lineEnd?: unknown;
                    };
                    if (
                        typeof range.lineStart !== "number" ||
                        typeof range.lineEnd !== "number" ||
                        !Number.isInteger(range.lineStart) ||
                        !Number.isInteger(range.lineEnd) ||
                        range.lineStart < 0 ||
                        range.lineEnd < 0 ||
                        range.lineEnd < range.lineStart
                    ) {
                        const toolResponse: ToolResponse = {
                            name: toolName,
                            content: "",
                            error: "lines must include non-negative integer lineStart and lineEnd values, with lineEnd greater than or equal to lineStart"
                        };
                        return toolResponse;
                    }

                    lineStart = range.lineStart;
                    lineEnd = range.lineEnd;
                }

                const { content, error } = await readFunction(path, lineStart, lineEnd);
                const toolResponse: ToolResponse = {
                    name: toolName,
                    content,
                    error
                };
                if (error) {
                    process.stdout.write(`Error in read tool: ${error}\n`);
                }
                else if (content) {
                    process.stdout.write('Read tool executed successfully\n');
                }
                return toolResponse;
            case "edit": {
                process.stdout.write("Tool call: edit\n");
                const path = argumentList["path"];
                const content = argumentList["content"];
                const oldContent = argumentList["oldContent"];
                const lineStart = argumentList["lineStart"];
                const lineEnd = argumentList["lineEnd"];

                if (typeof path !== "string" || path.trim() === "") {
                    return { name: toolName, content: "", error: "path must be a non-empty string" };
                }
                if (typeof content !== "string") {
                    return { name: toolName, content: "", error: "content must be a string" };
                }
                if (typeof oldContent !== "string") {
                    return { name: toolName, content: "", error: "oldContent must be a string" };
                }
                if (
                    !Number.isInteger(lineStart) ||
                    !Number.isInteger(lineEnd) ||
                    lineStart < 0 ||
                    lineEnd < lineStart
                ) {
                    return {
                        name: toolName,
                        content: "",
                        error: "lineStart and lineEnd must be non-negative integers, with lineEnd greater than or equal to lineStart"
                    };
                }

                const result = await editFunction(path, content, oldContent, lineStart, lineEnd);
                if (result.error) {
                    process.stdout.write(`Error in edit tool: ${result.error}\n`);
                } else {
                    process.stdout.write("Edit tool executed successfully\n");
                }
                return { name: toolName, ...result };
            }
            case "shell": {
                process.stdout.write("Tool call: shell\n");
                const command = argumentList["command"];
                if (typeof command !== "string" || command.trim() === "") {
                    return { name: toolName, content: "", error: "command must be a non-empty string" };
                }

                const result = await shellFunction(command);
                if (result.error) {
                    process.stdout.write(`Error in shell tool: ${result.error}\n`);
                } else {
                    process.stdout.write("Shell tool executed successfully\n");
                }
                return { name: toolName, ...result };
            }
            default:
                throw new Error(`Unknown tool: ${toolName}`);
        }
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`[${toolName}] ${reason}`);
    }
}

async function ollamaRunStream(config: AgentConfig): Promise<Message> {
    const response = await fetch(ollama_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
    });

    if (!response.ok) {
        throw new Error(`Error communicating with Ollama: ${response.status} ${response.statusText}`);
    }

    if (!response.body) {
        throw new Error("Response body is null");
    }

    // using native Bun streaming API to read the response body
    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let buffer = "";
    let content = "";
    let toolCallsList: ToolCall[] = [];

    const processChunk = (part: string) => {
        const chunk = JSON.parse(part) as OllamaChunk;
        if (chunk.error) {
            throw new Error(`Error from Ollama: ${chunk.error}`);
        }

        if (Array.isArray(chunk.message?.tool_calls) && chunk.message.tool_calls.length > 0) {
            toolCallsList.push(...chunk.message.tool_calls);
        }

        const token = chunk.message?.content || "";
        if (token) {
            process.stdout.write(token);
            content += token;
        }
    }

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf("\n");
        while (boundary !== -1) {
            const part = buffer.slice(0, boundary).trim();
            if (part) {
                processChunk(part);
            }
            buffer = buffer.slice(boundary + 1);
            boundary = buffer.indexOf("\n");
        }
    }
    buffer += decoder.decode();

    const remaining = buffer.trim();
    if (remaining) {
        processChunk(remaining);
    }

    process.stdout.write("\n"); // Add a newline after the streaming output
    toolCallsList = toolCallsList.map((toolCall) => {
        return {
            function: {
                name: toolCall.function.name,
                arguments: toolCall.function.arguments
            }
        };
    });
    const assistantMessage: Message = {
        role: "assistant",
        content: content || "",
        tool_calls: toolCallsList || []
    };

    return assistantMessage;
}

async function ollamaRun(config: AgentConfig): Promise<Message> {
    const response = await fetch(ollama_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
    });
    const data = await response.json();
    const toolCallsList: ToolCall[] = data.message.tool_calls.map((toolCall: any) => ({
        function: {
            name: toolCall.function.name,
            arguments: toolCall.function.arguments
        }
    }));
    const assistantMessage: Message = {
        role: "assistant",
        content: data.message.content || "",
        tool_calls: toolCallsList || []
    };
    process.stdout.write(`${assistantMessage.content}\n`);
    return assistantMessage;
}


export async function runAgentLoop(input: string, config: AgentConfig): Promise<Message[]> {
    try {
        config.messages.push({
            role: "user",
            content: input
        });
        const assistantMessage = config.stream ? await ollamaRunStream(config) : await ollamaRun(config);
        config.messages.push(assistantMessage);
        let toolCalls = assistantMessage.tool_calls || [];
        while (toolCalls.length > 0) {
            // while tool calls are present, call the tools and feed the output back into the agent
            const results = await Promise.allSettled(
                toolCalls.map(async (toolCall) => {
                    return processToolCall(toolCall.function.name, toolCall.function.arguments);
                })
            );
            // feed the results back into the agent
            results.map((result, index) => {
                if (result.status === "fulfilled") {
                    config.messages.push({
                        role: "tool",
                        content: result.value.content || result.value.error || "",
                        tool_name: result.value.name
                    });
                } else {
                    const toolName = toolCalls[index]!!.function.name;
                    const reason =
                        result.reason instanceof Error
                            ? result.reason.message
                            : typeof result.reason === "string"
                                ? result.reason
                                : JSON.stringify(result.reason);

                    config.messages.push({
                        role: "tool",
                        content: `Error calling tool ${toolName}: ${reason}`,
                        tool_name: toolName,
                    });
                }
            });
            const assistantMessage = config.stream ? await ollamaRunStream(config) : await ollamaRun(config);
            config.messages.push(assistantMessage);
            toolCalls = assistantMessage.tool_calls || [];
        }
        return config.messages;
    } catch (error) {
        throw new Error(`Error in runAgentLoop: ${error instanceof Error ? error.message : String(error)}`);
    }
}
