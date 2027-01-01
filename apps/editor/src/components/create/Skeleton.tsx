/** While the AI works: a sketch of what is coming, with what it is doing. */
import React, { useEffect, useState } from 'react';
import { Dots } from './Dots';

export type Waiting = 'questions' | 'script' | 'video';

const STAGES: Record<Waiting, string[]> = {
  questions: ['Reading your request', 'Looking at the brand and the references', 'Sorting out what is left to ask'],
  script: ['Choosing the story', 'Writing the beats', 'Checking reading time'],
  video: ['Loading fonts', 'Building and animating the scenes', 'Preparing the preview'],
};

const Bar: React.FC<{ l: number; a?: number }> = ({ l, a = 12 }) => <i className="create-bone" style={{ width: `${l}%`, height: a }} />;

export const Skeleton: React.FC<{ from: Waiting }> = ({ from }) => {
  const stages = STAGES[from];
  const [done, setDoneList] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setDoneList((n) => Math.min(n + 1, stages.length - 1)), 950);
    return () => clearInterval(t);
  }, [stages]);

  return (
    <div className="create-waiting create-appear" role="status">
      <p className="create-step">
        <Dots vivid />
        <span className="create-glowing" key={done}>
          {stages[done]}…
        </span>
      </p>

      {from === 'video' ? (
        <div className="create-ghost" aria-hidden="true">
          <i className="create-bone create-bone-screen" />
          <div className="create-ghost-scenes">
            {[0, 1, 2, 3, 4].map((n) => (
              <i key={n} className="create-bone" style={{ animationDelay: `${n * 120}ms` }} />
            ))}
          </div>
        </div>
      ) : (
        <div className="create-ghost" aria-hidden="true">
          {(from === 'questions' ? [0, 1] : [0, 1, 2, 3, 4]).map((n) => (
            <div key={n} className="create-ghost-card" style={{ animationDelay: `${n * 120}ms` }}>
              <Bar l={24} />
              <Bar l={72 - n * 6} a={16} />
              {from === 'questions' && (
                <div className="create-ghost-row">
                  <Bar l={28} a={44} />
                  <Bar l={28} a={44} />
                  <Bar l={28} a={44} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
