import { AbstractAgent, EventType, type BaseEvent, type RunAgentInput } from '@ag-ui/client';
import { Observable, from } from 'rxjs';

type Script = (input: RunAgentInput) => BaseEvent[];

/** Replays one scripted event list per run and records every RunAgentInput it received. */
export class FakeAgent extends AbstractAgent {
  inputs: RunAgentInput[] = [];
  constructor(private scripts: Script[]) {
    super();
  }
  run(input: RunAgentInput): Observable<BaseEvent> {
    this.inputs.push(structuredClone(input));
    const script = this.scripts[this.inputs.length - 1];
    if (!script) throw new Error(`no script for run ${this.inputs.length}`);
    return from([
      { type: EventType.RUN_STARTED, threadId: input.threadId, runId: input.runId },
      ...script(input),
      { type: EventType.RUN_FINISHED, threadId: input.threadId, runId: input.runId },
    ] as BaseEvent[]);
  }
}

export const toolCall = (id: string, name: string, args: object): BaseEvent[] =>
  [
    { type: EventType.TOOL_CALL_START, toolCallId: id, toolCallName: name, parentMessageId: `m-${id}` },
    { type: EventType.TOOL_CALL_ARGS, toolCallId: id, delta: JSON.stringify(args) },
    { type: EventType.TOOL_CALL_END, toolCallId: id },
  ] as BaseEvent[];

export const say = (id: string, text: string): BaseEvent[] =>
  [
    { type: EventType.TEXT_MESSAGE_START, messageId: id, role: 'assistant' },
    { type: EventType.TEXT_MESSAGE_CONTENT, messageId: id, delta: text },
    { type: EventType.TEXT_MESSAGE_END, messageId: id },
  ] as BaseEvent[];
