#!/usr/bin/env bun
import { runAgentLoop } from "./agentLoop.ts";
import { read, edit, shell } from "./toolFunctions";
import type { AgentConfig, Message } from "./types-mono";
import { systemPrompt, model } from "./types-mono";

const main = async () => {
    const prompt = "; ";
    process.stdout.write("pico chat\n");
    process.stdout.write("[Type /exit to quit]\n");
    process.stdout.write(prompt);
    // application loop
    let messages: Message[] = [
        {
            role: "system",
            content: systemPrompt
        }
    ]
    const config: AgentConfig = {
        model,
        messages,
        tools: [read, edit, shell],
        stream: true,
        think: false,
    }

    for await (const line of console) {
        process.on("SIGINT", () => {
            process.stdout.write("\nExiting...\n");
            process.exit(0);
        });
        if (line.trim() === "/exit") {
            process.stdout.write("Exiting...\n");
            break;
        }
        const newMessages = await runAgentLoop(line.trim(), config);
        messages = newMessages;
        process.stdout.write(prompt);
    }
};
await main();
