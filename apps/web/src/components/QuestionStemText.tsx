'use client';

import React from 'react';

interface QuestionStemTextProps {
  text: string;
  className?: string;
}

function normalizeTableRows(group: string[]): string[][] {
  const rows = group.map((line) => line.split(' | ').map((cell) => cell.trim()));
  if (
    rows[0] &&
    rows[0].length >= 2 &&
    (rows[0][0].toLowerCase() === 'mber/sym' || rows[0][0].toLowerCase() === 'number/sym') &&
    rows[0][1].toLowerCase().startsWith('bol ')
  ) {
    rows[0] = ['Number/Symbol', rows[0][1].slice(4).trim(), ...rows[0].slice(2)];
  }
  const maxCols = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => {
    if (r.length >= maxCols) return r;
    return [...r, ...Array(maxCols - r.length).fill('')];
  });
}

export function QuestionStemText({ text, className = '' }: QuestionStemTextProps) {
  const lines = text.split(/\r?\n/);
  const blocks: Array<{ kind: 'text' | 'table'; lines: string[] }> = [];

  for (const line of lines) {
    const kind: 'text' | 'table' = line.includes(' | ') ? 'table' : 'text';
    const last = blocks[blocks.length - 1];
    if (!last || last.kind !== kind) {
      blocks.push({ kind, lines: [line] });
    } else {
      last.lines.push(line);
    }
  }

  return (
    <div className={className}>
      {blocks.map((block, idx) => {
        if (block.kind === 'table' && block.lines.length >= 2) {
          const rows = normalizeTableRows(block.lines);
          return (
            <div key={idx} className="table-responsive my-2">
              <table className="table table-bordered table-sm align-middle text-center mb-0 bg-white">
                <tbody>
                  {rows.map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx === 0 ? 'table-light fw-semibold' : ''}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={cIdx === 0 ? 'fw-semibold bg-light text-nowrap px-2' : 'px-2'}
                          style={{ fontSize: '0.82rem' }}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        const joined = block.lines.join('\n').trim();
        if (!joined) return null;
        return (
          <div key={idx} style={{ whiteSpace: 'pre-line' }}>
            {joined}
          </div>
        );
      })}
    </div>
  );
}
