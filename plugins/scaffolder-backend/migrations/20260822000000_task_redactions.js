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

// @ts-check

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('task_redactions', table => {
    table.comment('Sensitive redaction values learned by a scaffolder task');
    table
      .uuid('task_id')
      .primary()
      .references('id')
      .inTable('tasks')
      .notNullable()
      .onDelete('CASCADE');
    table
      .text('values')
      .notNullable()
      .comment('A JSON encoded array of sensitive values');
  });

  // Historical tasks may have learned values that are no longer present in
  // their task row. Preserve availability without claiming complete history by
  // making their redaction state fail closed.
  await knex('task_redactions').insert(
    knex('tasks').select({
      task_id: 'id',
      values: knex.raw('?', [
        JSON.stringify(['\0scaffolder-redaction-overflow\0']),
      ]),
    }),
  );
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('task_redactions');
};
