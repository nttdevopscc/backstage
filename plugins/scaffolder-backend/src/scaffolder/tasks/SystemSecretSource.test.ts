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

import { Config, ConfigReader } from '@backstage/config';
import { loadConfigSchema } from '@backstage/config-loader';
import { SystemSecretSource } from './SystemSecretSource';

async function createFixture(initialSecret: string) {
  let current = new ConfigReader({ secret: initialSecret });
  let onChange: (() => void) | undefined;
  const unsubscribe = jest.fn();
  const config = {
    getOptional: () => current.getOptional(),
    subscribe(callback: () => void) {
      onChange = callback;
      return { unsubscribe };
    },
  } as unknown as Config;
  const schema = await loadConfigSchema({
    serialized: {
      schemas: [
        {
          value: {
            type: 'object',
            properties: {
              secret: { type: 'string', visibility: 'secret' },
            },
          },
          path: '/mock',
        },
      ],
      backstageConfigSchemaVersion: 1,
    },
  });

  return {
    config,
    schema,
    unsubscribe,
    update(secret: string) {
      current = new ConfigReader({ secret });
      onChange?.();
    },
  };
}

describe('SystemSecretSource', () => {
  it('returns an initial schema-classified snapshot', async () => {
    const fixture = await createFixture('initial-secret');
    const source = new SystemSecretSource(fixture);

    const subscription = source.subscribe(() => {});

    expect(Array.from(subscription.secrets)).toEqual(['initial-secret']);
  });

  it('notifies active attempts with a fresh snapshot on config changes', async () => {
    const fixture = await createFixture('initial-secret');
    const source = new SystemSecretSource(fixture);
    const listener = jest.fn();
    const subscription = source.subscribe(listener);

    fixture.update('rotated-secret');

    expect(listener).toHaveBeenCalledTimes(1);
    expect(Array.from(listener.mock.calls[0][0])).toEqual(['rotated-secret']);
    expect(Array.from(subscription.secrets)).toEqual(['initial-secret']);
    expect(Array.from(source.subscribe(() => {}).secrets)).toEqual([
      'rotated-secret',
    ]);
  });

  it('subscribes the listener before returning its snapshot', async () => {
    const fixture = await createFixture('initial-secret');
    const source = new SystemSecretSource(fixture);
    const listener = jest.fn();

    const subscription = source.subscribe(listener);
    fixture.update('rotated-secret');

    expect(Array.from(subscription.secrets)).toEqual(['initial-secret']);
    expect(Array.from(listener.mock.calls[0][0])).toEqual(['rotated-secret']);
  });

  it('unsubscribes attempt listeners and the config subscription', async () => {
    const fixture = await createFixture('initial-secret');
    const source = new SystemSecretSource(fixture);
    const listener = jest.fn();
    const subscription = source.subscribe(listener);

    subscription.unsubscribe();
    fixture.update('rotated-secret');
    source.close();

    expect(listener).not.toHaveBeenCalled();
    expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
