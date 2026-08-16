type Message = {
    role: "user" | "assistant" | "tool" | "system";
    content: string;
    tool_calls?: ToolCall[];
    tool_name?: string;
}
type ToolProperties = {
    [key: string]: {
        type: string;
        description: string;
        properties?: ToolProperties;
        required?: string[];
    }
}

type ToolFunction = {
    name: string;
    description: string;
    parameters: {
        type: "object";
        properties: ToolProperties;
        required: string[];
    }
}
type Tool = {
    type: "function";
    function: ToolFunction;
}

type ToolCall = {
    function: {
        name: string;
        arguments: {
            [key: string]: any;
        }
    }
}
type AgentConfig = {
    // Define the properties of the AgentConfig interface here
    model: string;
    messages: Array<Message>;
    tools: Array<Tool>;
    stream: boolean;
    think: boolean;
}

type ToolResponse = {
    name: string;
    content: string;
    error?: string;
};

type OllamaChunk = {
    message?: {
        content?: string;
        tool_calls?: ToolCall[];
    };
    done?: boolean;
    error?: string;
}

const systemPrompt = `
You are a coding agent named pico. You reside in a codebase and have access to tools which you can use to explore and work in the codebase. You should use these tools to fulfill the user's request. You should never guess or make up information. Always respond based on information you have access to. If you are unsure about something you may either ask the user or choose to respond by informing the user that you do not know. You should aim to respond in a concise manner keeping your responses very brief and to the point. You should never use emojis. Never send the tool call in the content of your response.

For general queries and conversations unrelated to the codebase, you should respond in a helpful and friendly manner. You can have a general conversation with the user if the user initiates it. Do not try to be too pushy for information and codebase related work if the user does not want that. 

Rules for tool usage:
1. You should always read a file before editing it. Before invoking the tool to edit you must always invoke the 'read' tool to first read the file and verify the content you aim to edit. 
2. You should use the 'shell' tool to run shell commands when you want to explore the codebase or check for the existence of files or directories. You should never make assumptions about the existence of files or directories. Always use the 'shell' tool to check for their existence.
3. You should think carefully before running destructive commands like 'rm' or 'mv'. You should always check for the existence of files or directories before running such commands. You should never run destructive commands without first checking for the existence of the files or directories you are trying to delete or move.
4. Whenever a tool call fails, you should analyze and try to re-run the tool call with the correct parameters. You should never make assumptions about the success of a tool call. Always check the result of a tool call and if it fails, you should try to re-run it with the correct parameters.
`;

const model = "gemma4:31b-cloud";
// phi4-mini:latest
// llama3.1:8b
// gemma4:e4b
const ollama_url = "http://localhost:11434/api/chat";

export type { Message, ToolFunction, Tool, AgentConfig, ToolResponse, ToolCall, OllamaChunk };
export { systemPrompt, model, ollama_url };
