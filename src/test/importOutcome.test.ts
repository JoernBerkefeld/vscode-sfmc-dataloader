import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import Module from 'node:module';
import path from 'node:path';
import type * as vscode from 'vscode';
import { buildOutcomeMessages, createImportOutcomeCollector } from '../importOutcome';
import type { McdataProcessOutcome } from '../mcdataProcessLifecycle';
import * as runOutput from '../sfmcDataOutput';

describe('createImportOutcomeCollector', () => {
    it('separates completed imports from problems across chunks and streams', () => {
        const collector = createImportOutcomeCollector();
        collector.stdout('14:03:22 info: Import comp');
        collector.stdout(
            'leted: org/bu DE "Orders" (12 rows)\r\n14:03:23 info: Uploading batch 1\n'
        );
        collector.stderr('14:03:23 error: Import problem: org/bu DE "Missing" was skipped\n');
        collector.stdout('14:03:24 info: Total imports completed: 1\n');
        collector.stderr('14:03:24 error: Total import problems: 1\n');
        collector.flush();
        assert.deepEqual(collector.result(), {
            completed: ['org/bu DE "Orders" (12 rows)'],
            problems: ['org/bu DE "Missing" was skipped'],
            moreCompleted: 0,
            moreProblems: 0,
            stopError: undefined,
            stopErrorLead: undefined,
            lastError: undefined,
        });
    });

    it('accepts locale formatted times', () => {
        const collector = createImportOutcomeCollector();
        collector.stdout(
            '2:03:22 PM info: Import completed: a\n14.03.22 info: Import completed: b\n'
        );
        collector.stdout('١٤:٠٣:٢٢ info: Import completed: c\n');
        assert.deepEqual(collector.result().completed, ['a', 'b', 'c']);
    });

    it('keeps the first line of the error that stopped the run', () => {
        const collector = createImportOutcomeCollector();
        collector.stderr('(node:1234) ExperimentalWarning: something\n');
        collector.stderr('14:03:22 error: Request failed\n');
        collector.stderr(
            'Import stopped: not all files are saved as UTF-8.\nNo data was changed.\n\n'
        );
        collector.stderr('How to fix this:\n  - export again');
        collector.flush();
        const result = collector.result();
        assert.equal(result.stopError, 'Import stopped: not all files are saved as UTF-8.');
        assert.equal(result.lastError, 'Request failed');
    });

    it('keeps the logged first line of an error whose further lines have no prefix', () => {
        const collector = createImportOutcomeCollector();
        collector.stderr('14:03:22 error: Import stopped: not all files are saved as UTF-8.\n');
        collector.stdout('14:03:22 info: unrelated\n');
        collector.stderr(
            'Special characters would be damaged. No data was changed.\n\nHow to fix\n'
        );
        const result = collector.result();
        assert.equal(result.stopErrorLead, 'Import stopped: not all files are saved as UTF-8.');
        assert.equal(
            buildOutcomeMessages('r', true, result).problem,
            'SFMC Data Loader r — what did not work: Import stopped: not all files are saved as UTF-8. Special characters would be damaged. No data was changed.'
        );
    });

    it('does not join a result line or a total with the error that stopped the run', () => {
        const collector = createImportOutcomeCollector();
        collector.stderr(
            '14:03:22 error: Import problem: a\n14:03:22 error: Total import problems: 1\n'
        );
        collector.stderr('Stopped\n');
        assert.equal(collector.result().stopErrorLead, undefined);
        assert.equal(collector.result().stopError, 'Stopped');
    });

    it('does not treat earlier plain stderr text as the final error', () => {
        const collector = createImportOutcomeCollector();
        collector.stderr('some notice\n14:03:22 warn: careful\n');
        assert.equal(collector.result().stopError, undefined);
    });

    it('cuts an over-long line once and keeps reading the next line', () => {
        const collector = createImportOutcomeCollector();
        collector.stderr(`14:03:22 error: Import problem: ${'x'.repeat(10_000)}`);
        collector.stderr(`${'y'.repeat(10_000)}\n14:03:23 error: Import problem: short\n`);
        const { problems } = collector.result();
        assert.equal(problems.length, 2);
        assert.ok(problems[0].length < 5000);
        assert.ok(problems[0].endsWith('…'));
        assert.ok(!problems[0].includes('y'));
        assert.equal(problems[1], 'short');
    });

    it('keeps a bounded amount of result text and counts the rest', () => {
        const collector = createImportOutcomeCollector();
        const entry = 'x'.repeat(1000);
        for (let index = 0; index < 50; index++) {
            collector.stderr(`14:03:22 error: Import problem: ${entry}
`);
        }
        collector.stdout(`14:03:22 info: Import completed: ${'y'.repeat(9000)}
`);
        const result = collector.result();
        assert.equal(result.problems.length, 4);
        assert.equal(result.moreProblems, 46);
        assert.equal(result.completed.length, 1, 'one result is always kept');
        assert.match(
            buildOutcomeMessages('r', true, result).problem ?? '',
            /x • \(\+46 more, see More Details\)$/
        );
    });

    it('ignores output without results', () => {
        const collector = createImportOutcomeCollector();
        collector.stdout('14:03:22 info: Downloading batch 1 of 2\nplain text\n');
        collector.flush();
        assert.deepEqual(collector.result(), {
            completed: [],
            problems: [],
            moreCompleted: 0,
            moreProblems: 0,
            stopError: undefined,
            stopErrorLead: undefined,
            lastError: undefined,
        });
    });
});

describe('buildOutcomeMessages', () => {
    const none = { completed: [], problems: [] };

    it('builds two separate messages', () => {
        assert.deepEqual(
            buildOutcomeMessages('[run 1] BU org/bu', true, {
                completed: ['A', 'B'],
                problems: ['C was skipped'],
                stopError: 'Stopped early',
            }),
            {
                problem:
                    'SFMC Data Loader [run 1] BU org/bu — what did not work: C was skipped • Stopped early',
                completed: 'SFMC Data Loader [run 1] BU org/bu — what worked: A • B',
            }
        );
    });

    it('falls back to the last logged error of a failed run', () => {
        assert.deepEqual(
            buildOutcomeMessages('r', true, { ...none, lastError: 'Request failed' }),
            {
                problem: 'SFMC Data Loader r — what did not work: Request failed',
            }
        );
    });

    it('does not report plain stderr text or logged errors of a successful run', () => {
        assert.deepEqual(
            buildOutcomeMessages('r', false, { ...none, stopError: 'notice', lastError: 'old' }),
            {}
        );
    });

    it('returns nothing for a CLI without result lines', () => {
        assert.deepEqual(buildOutcomeMessages('r', true, none), {});
        assert.deepEqual(buildOutcomeMessages('r', false, none), {});
    });
});

/**
 * Runs the real progress helper with only the host and process boundaries replaced.
 * @param outcome - Process result.
 * @param stdout - Text written by mcdata to stdout.
 * @param stderr - Text written by mcdata to stderr.
 * @returns {Promise<{ infos: string[], errors: string[], warnings: string[] }>} Notifications shown.
 */
async function run(outcome: McdataProcessOutcome, stdout: string, stderr: string) {
    const infos: string[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];
    const dependencies: Record<string, unknown> = {
        vscode: {
            ProgressLocation: { Notification: 15 },
            window: {
                showInformationMessage: async (message: string) => void infos.push(message),
                showErrorMessage: async (message: string) => void errors.push(message),
                showWarningMessage: async (message: string) => void warnings.push(message),
                withProgress: async (
                    _options: unknown,
                    task: (progress: unknown, token: unknown) => Promise<unknown>
                ) => task({ report() {} }, {}),
            },
        },
        './config': { getProjectConfiguration: () => ({ get: () => false }) },
        './mcdataPrefix': {
            resolveMcdataLaunch: async () => ({ executable: 'node', prefixArgs: [] }),
        },
        './mcdataProcessLifecycle': {
            mcdataProcesses: {
                run: async (options: {
                    onStdout(chunk: Buffer): void;
                    onStderr(chunk: Buffer): void;
                }) => {
                    options.onStdout(Buffer.from(stdout));
                    options.onStderr(Buffer.from(stderr));
                    return outcome;
                },
            },
        },
        './sfmcDataOutput': {
            ...runOutput,
            getSfmcDataOutputChannel: () => ({ append() {}, appendLine() {}, show() {} }),
        },
        './telemetry': { getReporter() {} },
    };
    const loadable = Module as typeof Module & {
        _load(request: string, parent: NodeModule | undefined, isMain: boolean): unknown;
    };
    const original = loadable._load.bind(Module);
    delete require.cache[require.resolve('../runMcdata')];
    loadable._load = function (request, parent, isMain) {
        return dependencies[request] ?? original(request, parent, isMain);
    };
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- Reload the real helper under the host boundary mock.
        const runner = require('../runMcdata') as typeof import('../runMcdata');
        await runner.runMcdataWithProgress(
            {} as vscode.ExtensionContext,
            path.resolve('synthetic-project'),
            ['import', 'org/bu', '--de', 'Orders', '--de', 'Missing'],
            { progressTitle: 'test', telemetryCommand: 'sfmc-data.importDE' }
        );
    } finally {
        loadable._load = original;
        delete require.cache[require.resolve('../runMcdata')];
    }
    return { infos, errors, warnings };
}

describe('runMcdataWithProgress result notifications', () => {
    const completed = '14:03:22 info: Import completed: org/bu DE "Orders"\n';
    const problem = '14:03:23 error: Import problem: org/bu DE "Missing" was skipped\n';

    it('shows what did not work and what worked as separate notifications', async () => {
        const result = await run({ status: 'failed', exitCode: 1 }, completed, problem);
        assert.equal(result.errors.length, 1);
        assert.match(result.errors[0], /what did not work: org\/bu DE "Missing" was skipped$/);
        assert.equal(result.infos.length, 1);
        assert.match(result.infos[0], /what worked: org\/bu DE "Orders"$/);
    });

    it('names what worked instead of the general success message', async () => {
        const result = await run({ status: 'success' }, completed, '');
        assert.deepEqual(result.errors, []);
        assert.equal(result.infos.length, 1);
        assert.match(result.infos[0], /what worked: org\/bu DE "Orders"$/);
    });

    it('shows the error that stopped a run', async () => {
        const result = await run(
            { status: 'failed', exitCode: 1 },
            '',
            'Import stopped: not UTF-8.\nMore\n'
        );
        assert.equal(result.errors.length, 1);
        assert.match(result.errors[0], /what did not work: Import stopped: not UTF-8\.$/);
        assert.deepEqual(result.infos, []);
    });

    it('keeps the previous messages for a CLI without result lines', async () => {
        const failed = await run({ status: 'failed', exitCode: 2 }, 'plain\n', '');
        assert.match(failed.errors[0], /mcdata exited with code 2\.$/);
        const succeeded = await run({ status: 'success' }, 'plain\n', '');
        assert.match(succeeded.infos[0], /mcdata finished successfully\.$/);
    });

    it('keeps results next to the cancellation warning', async () => {
        const result = await run({ status: 'cancelled' }, completed, problem);
        assert.equal(result.warnings.length, 1);
        assert.equal(result.errors.length, 1);
        assert.equal(result.infos.length, 1);
    });
});

describe('installed loader output', () => {
    it('reports a file that is not UTF-8 as a problem, without contacting an org', () => {
        const loaderRoot = path.resolve(__dirname, '../../../node_modules/sfmc-dataloader');
        const manifest = JSON.parse(
            readFileSync(path.join(loaderRoot, 'package.json'), 'utf8')
        ) as {
            version: string;
        };
        assert.equal(manifest.version, '4.2.0');
        const project = mkdtempSync(path.join(os.tmpdir(), 'vscode-loader-outcome-'));
        writeFileSync(
            path.join(project, '.mcdatarc.json'),
            JSON.stringify({ credentials: { C: { businessUnits: { B: 123 } } } })
        );
        writeFileSync(
            path.join(project, '.mcdata-auth.json'),
            JSON.stringify({
                C: {
                    client_id: 'synthetic',
                    client_secret: 'synthetic',
                    auth_url: 'https://mcabcdefghijklmnopqrstuvwxyz.auth.marketingcloudapis.com/',
                },
            })
        );
        const file = path.join(project, 'Customers.csv');
        // "id" and a Latin-1 "ä": the encoding check stops the run before any request.
        writeFileSync(file, Buffer.from('id\nä\n', 'latin1'));
        const run = spawnSync(
            process.execPath,
            [
                path.join(loaderRoot, 'bin', 'mcdata.mjs'),
                'import',
                'C/B',
                '--file',
                file,
                '--no-backup-before-import',
            ],
            { cwd: project, encoding: 'utf8', timeout: 30_000 }
        );
        assert.equal(run.status, 1, run.stdout + run.stderr);
        const collector = createImportOutcomeCollector();
        collector.stdout(run.stdout);
        collector.stderr(run.stderr);
        collector.flush();
        const result = collector.result();
        assert.deepEqual(result.completed, []);
        assert.deepEqual(result.problems, []);
        assert.equal(result.lastError, 'Import stopped: not all files are saved as UTF-8.');
        const messages = buildOutcomeMessages('r', true, result);
        assert.match(
            messages.problem ?? '',
            /^SFMC Data Loader r — what did not work: Import stopped: not all files are saved as UTF-8\. \S/
        );
        assert.equal(messages.completed, undefined);
    });
});
