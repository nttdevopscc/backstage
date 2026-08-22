/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { JsonObject, JsonValue } from '@backstage/types';

type Match = { start: number; end: number };

function thrownValueType(value: unknown): string {
  return value === null ? 'null' : typeof value;
}

/**
 * Redacts the exact sensitive values known to one Scaffolder task attempt.
 *
 * Values are add-only so that data removed or rotated during an attempt stays
 * protected in diagnostics produced later in the same attempt.
 */
export class TaskRedacter {
  readonly #values = new Set<string>();
  #sortedValues: string[] = [];

  add(values: Iterable<string>): void {
    let changed = false;
    for (const valueToTrim of values) {
      if (typeof valueToTrim !== 'string') {
        continue;
      }

      const value = valueToTrim.trim();
      if (value.length <= 1 || this.#values.has(value)) {
        continue;
      }

      this.#values.add(value);
      changed = true;
    }

    if (changed) {
      this.#sortedValues = Array.from(this.#values).sort(
        (a, b) => b.length - a.length,
      );
    }
  }

  addJson(value: JsonValue): void {
    const values: string[] = [];

    const visit = (item: JsonValue): void => {
      if (typeof item === 'string') {
        values.push(item);
      } else if (Array.isArray(item)) {
        for (const child of item) {
          visit(child);
        }
      } else if (item && typeof item === 'object') {
        for (const [key, child] of Object.entries(item)) {
          values.push(key);
          if (child !== undefined) {
            visit(child);
          }
        }
      }
    };

    visit(value);
    this.add(values);
  }

  redactString(value: string): string {
    if (this.#sortedValues.length === 0) {
      return value;
    }

    const matches: Match[] = [];
    for (const sensitiveValue of this.#sortedValues) {
      let start = value.indexOf(sensitiveValue);
      while (start !== -1) {
        matches.push({ start, end: start + sensitiveValue.length });
        start = value.indexOf(sensitiveValue, start + 1);
      }
    }

    if (matches.length === 0) {
      return value;
    }

    matches.sort((a, b) => a.start - b.start || b.end - a.end);
    const merged: Match[] = [];
    for (const match of matches) {
      const previous = merged.at(-1);
      if (previous && match.start <= previous.end) {
        previous.end = Math.max(previous.end, match.end);
      } else {
        merged.push({ ...match });
      }
    }

    let result = '';
    let cursor = 0;
    for (const match of merged) {
      result += `${value.slice(cursor, match.start)}***`;
      cursor = match.end;
    }
    return result + value.slice(cursor);
  }

  redactJson(value: JsonValue): JsonValue {
    if (typeof value === 'string') {
      return this.redactString(value);
    }
    if (Array.isArray(value)) {
      return value.map(item => this.redactJson(item));
    }
    if (value && typeof value === 'object') {
      const result: JsonObject = {};
      for (const [key, child] of Object.entries(value)) {
        if (child !== undefined) {
          Object.defineProperty(result, this.redactString(key), {
            configurable: true,
            enumerable: true,
            value: this.redactJson(child),
            writable: true,
          });
        }
      }
      return result;
    }
    return value;
  }

  redactBuffer(value: Buffer): Buffer {
    const matches: Match[] = [];
    for (const sensitiveValue of this.#sortedValues) {
      const needle = Buffer.from(sensitiveValue, 'utf8');
      let start = value.indexOf(needle);
      while (start !== -1) {
        matches.push({ start, end: start + needle.length });
        start = value.indexOf(needle, start + 1);
      }
    }

    if (matches.length === 0) {
      return Buffer.from(value);
    }

    matches.sort((a, b) => a.start - b.start || b.end - a.end);
    const merged: Match[] = [];
    for (const match of matches) {
      const previous = merged.at(-1);
      if (previous && match.start <= previous.end) {
        previous.end = Math.max(previous.end, match.end);
      } else {
        merged.push({ ...match });
      }
    }

    const chunks: Buffer[] = [];
    let cursor = 0;
    for (const match of merged) {
      chunks.push(value.subarray(cursor, match.start), Buffer.from('***'));
      cursor = match.end;
    }
    chunks.push(value.subarray(cursor));
    return Buffer.concat(chunks);
  }

  redactError(error: unknown): Error {
    if (typeof error === 'string') {
      return new Error(this.redactString(error));
    }

    if (
      (typeof error !== 'object' || error === null) &&
      typeof error !== 'function'
    ) {
      return new Error(
        `Task failed with thrown value of type ${thrownValueType(error)}`,
      );
    }

    let name: unknown;
    let message: unknown;
    let stack: unknown;
    try {
      const errorLike = error as {
        name?: unknown;
        message?: unknown;
        stack?: unknown;
      };
      name = errorLike.name;
      message = errorLike.message;
      stack = errorLike.stack;
    } catch {
      return new Error('Task failed');
    }

    const result = new Error(
      typeof message === 'string' ? this.redactString(message) : 'Task failed',
    );
    if (typeof name === 'string' && name) {
      result.name = this.redactString(name);
    }
    if (typeof stack === 'string') {
      result.stack = this.redactString(stack);
    }
    return result;
  }
}
