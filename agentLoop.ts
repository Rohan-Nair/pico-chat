import type { AgentConfig, Message, OllamaChunk, ToolCall, ToolResponse, OllamaResponse } from "./types-mono";
import { ollama_url } from "./types-mono";
import { readFunction } from "./toolFunctions";

async function processToolCall(toolName: string, parameters: ToolCall["function"]["arguments"]): Promise<ToolResponse> {
    // Implement the tool call logic here
    try {
        switch (toolName) {
            case "read":
                if (!parameters.properties.path) {
                    throw new Error("Missing required parameter: path");
                }
                if (parameters.properties.lineStart !== undefined && parameters.properties.lineEnd !== undefined) {
                    // check if lineStart and lineEnd are numbers 
                    if (typeof parameters.properties.lineStart !== "number" || typeof parameters.properties.lineEnd !== "number") {
                        throw new Error("lineStart and lineEnd must be numbers");
                    }
                    // check if lineStart and lineEnd are non-negative numbers
                    if (parameters.properties.lineStart as number < 0 || parameters.properties.lineEnd as number < 0) {
                        throw new Error("lineStart and lineEnd must be non-negative");
                    }
                }
                await readFunction(parameters.properties.path, parameters.properties.lineStart, parameters.properties.lineEnd);
                return { name: toolName, content: "Read tool executed successfully" };
            case "edit":
                return { name: toolName, content: "Edit tool executed successfully" };
            case "shell":
                // Implement the shell tool logic here
                return { name: toolName, content: "Shell tool executed successfully" };
            default:
                throw new Error(`Unknown tool: ${toolName}`);
        }
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`[${toolName}] ${reason}`);
    }

}

async function ollamaRunStream(config: AgentConfig): Promise<OllamaResponse> {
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

        if (Array.isArray(chunk.message?.toolCalls) && chunk.message.toolCalls.length > 0) {
            toolCallsList.push(...chunk.message.toolCalls);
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
    const remaining = buffer.trim();
    if (remaining) {
        processChunk(remaining);
    }

    process.stdout.write("\n"); // Add a newline after the streaming output

    return {
        content: { role: "assistant", content },
        toolCallsList
    };
}

async function ollamaRun(config: AgentConfig): Promise<OllamaResponse> {
    const response = await fetch(ollama_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
    });
    const data = await response.json();
    console.log("data object:", data);
    console.log(data.message?.content);
    return {
        content: data.content,
        toolCallsList: data.toolCalls || []
    };
}


export async function runAgentLoop(input: string, config: AgentConfig): Promise<Message[]> {
    try {
        config.messages.push({
            role: "user",
            content: input
        });
        const { content, toolCallsList } = config.stream ? await ollamaRunStream(config) : await ollamaRun(config);
        config.messages.push(content);
        let toolCalls = toolCallsList || [];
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
                        content: result.value.content,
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

            // call the agent again with the new messages
            const response = await fetch(ollama_url, {
                method: "POST",
                body: JSON.stringify(config)
            });
            const data = await response.json();
            config.messages.push({
                role: "assistant",
                content: data.content
            });
            toolCalls = data.toolCalls || [];
        }
        return config.messages;
    } catch (error) {
        throw new Error(`Error in runAgentLoop: ${error instanceof Error ? error.message : String(error)}`);
    }
}
