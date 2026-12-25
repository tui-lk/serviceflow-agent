import type { AgentProgressStep } from '../utils/agentProgress.ts';

interface AgentProgressPanelProps {
  status: string;
  steps: AgentProgressStep[];
}

export function AgentProgressPanel({ status, steps }: AgentProgressPanelProps) {
  if (steps.length === 0) return null;
  return (
    <div className="agent-progress-card" role="status" aria-live="polite">
      <div className="agent-progress-current">
        <span className="pulse-dot" />
        <span>{status || '正在处理…'}</span>
      </div>
      <ol className="agent-progress-steps" aria-label="处理步骤">
        {steps.map((step) => (
          <li
            key={step.id}
            className={`agent-progress-step agent-progress-step-${step.state}`}
            aria-current={step.state === 'running' ? 'step' : undefined}
          >
            <span className="agent-progress-marker" aria-hidden="true">
              {step.state === 'done' ? '✓' : step.state === 'error' ? '!' : '…'}
            </span>
            <span className="agent-progress-label">{step.label}</span>
            {step.durationMs != null && (
              <span className="agent-progress-duration">{Math.round(step.durationMs)} ms</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
