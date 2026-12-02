/**
 * Reads what worked and what did not from mcdata output.
 * No VS Code imports — safe to unit-test directly.
 *
 * The "Import completed:" and "Import problem:" prefixes are written by
 * sfmc-dataloader (lib/import-outcome.mjs, 4.2.0 or newer); change them there as well.
 */

/**
 * `<time> <level>: <message>` as written by the loader's logger. The time is locale
 * formatted, so only a leading digit is required.
 */
const LOG_LINE = /^\p{Nd}\S*(?: \S+)? (info|warn|error): (.*)$/u;
const OUTCOME = /^Import (completed|problem): (.+)$/;
/**
Totals repeat the outcome lines and are not a result of their own.
 */
const TOTALS = /^Total import(?:s completed| problems): /;
/**
Keeps memory bounded when a CLI writes a very long line or never writes a newline.
 */
const MAX_LINE_LENGTH = 4096;
/**
Text kept per result list: a notification stays readable and memory stays bounded.
One full line always fits; further results are only counted.
 */
const MAX_LIST_LENGTH = MAX_LINE_LENGTH;
/**
Node.js runtime notices such as "(node:1234) Warning: …" are not the error that stopped the run.
 */
const NODE_NOTICE = /^\(/;

export type ImportOutcome = {
    /**
    One entry per import that worked.
     */
    completed: string[];
    /**
    One entry per import that did not work.
     */
    problems: string[];
    /**
    Further completed imports and problems that were counted but not kept.
     */
    moreCompleted?: number;
    moreProblems?: number;
    /**
    First line of the error that stopped the run, if any.
     */
    stopError?: string;
    /**
    Logged error directly above `stopError`: the CLI logs the first line of some errors
    with a prefix and prints their further lines without one.
     */
    stopErrorLead?: string;
    /**
    Last logged error, for runs that failed without any entry in `problems`.
     */
    lastError?: string;
};

/**
 * Keeps entries while their combined text fits and counts the rest.
 * @returns {{ add: (entry: string) => void, entries: string[], more: () => number }} Bounded list.
 */
function createBoundedList() {
    const entries: string[] = [];
    let length = 0;
    let more = 0;
    return {
        entries,
        add(entry: string): void {
            if (more > 0 || (entries.length > 0 && length + entry.length > MAX_LIST_LENGTH)) {
                more++;
                return;
            }
            entries.push(entry);
            length += entry.length;
        },
        more: () => more,
    };
}

export type OutcomeMessages = { problem?: string; completed?: string };

/**
 * Splits a stream into lines and cuts over-long lines instead of buffering them.
 * @param onLine - Receives every line once, without its line break.
 * @returns {{ append: (text: string) => void, flush: () => void }} Line splitter.
 */
function createLineSplitter(onLine: (line: string) => void) {
    let pending = '';
    let isCut = false;
    const keep = (text: string): void => {
        if (isCut) return;
        pending += text;
        if (pending.length > MAX_LINE_LENGTH) {
            pending = `${pending.slice(0, MAX_LINE_LENGTH)}…`;
            isCut = true;
        }
    };
    const end = (): void => {
        onLine(pending.endsWith('\r') ? pending.slice(0, -1) : pending);
        pending = '';
        isCut = false;
    };
    return {
        append(text: string): void {
            let start = 0;
            for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', start)) {
                keep(text.slice(start, index));
                end();
                start = index + 1;
            }
            keep(text.slice(start));
        },
        flush(): void {
            if (pending) end();
        },
    };
}

/**
 * Collects results from already redacted mcdata output.
 * @returns {object} Stream sinks, a flush for unfinished lines and the collected result.
 */
export function createImportOutcomeCollector() {
    const completed = createBoundedList();
    const problems = createBoundedList();
    let lastError: string | undefined;
    // An error that stops the run is printed last, without a log prefix, possibly on several lines.
    let stopError: string | undefined;
    let isInStopError = false;
    let stopErrorLead: string | undefined;
    // Set while the last stderr line was a logged error that is not a result or total.
    // Lines on stdout do not separate it from the unprefixed lines that follow on stderr.
    let errorAbove: string | undefined;

    const onLogLine = (level: string, message: string): void => {
        const outcome = OUTCOME.exec(message);
        if (outcome) {
            (outcome[1] === 'completed' ? completed : problems).add(outcome[2]);
        } else if (level === 'error' && !TOTALS.test(message)) {
            lastError = message;
        }
    };
    const stdout = createLineSplitter((line) => {
        const log = LOG_LINE.exec(line);
        if (log) onLogLine(log[1], log[2]);
    });
    const stderr = createLineSplitter((line) => {
        const log = LOG_LINE.exec(line);
        if (log) {
            onLogLine(log[1], log[2]);
            const isPlainError =
                log[1] === 'error' && !OUTCOME.test(log[2]) && !TOTALS.test(log[2]);
            errorAbove = isPlainError ? log[2] : undefined;
            stopError = undefined;
            stopErrorLead = undefined;
            isInStopError = false;
        } else if (!isInStopError && line.trim() && !NODE_NOTICE.test(line)) {
            stopError = line.trim();
            stopErrorLead = errorAbove;
            isInStopError = true;
        } else if (!isInStopError) {
            errorAbove = undefined;
        }
    });
    return {
        stdout: stdout.append,
        stderr: stderr.append,
        flush(): void {
            stdout.flush();
            stderr.flush();
        },
        result: (): ImportOutcome => ({
            completed: [...completed.entries],
            problems: [...problems.entries],
            moreCompleted: completed.more(),
            moreProblems: problems.more(),
            stopError,
            stopErrorLead,
            lastError,
        }),
    };
}

/**
 * @param entries - Kept results.
 * @param more - Number of results that were only counted.
 * @returns {string} One line for a notification.
 */
function list(entries: string[], more: number): string {
    return entries.join(' • ') + (more > 0 ? ` • (+${more} more, see More Details)` : '');
}

/**
 * Builds the two separate notifications. A notification cannot show line breaks.
 * @param runLabel - Run tag and project/BU context.
 * @param isFailed - Whether mcdata ended with an error.
 * @param outcome - Collected results.
 * @returns {OutcomeMessages} Texts to show; empty when the output had no results.
 */
export function buildOutcomeMessages(
    runLabel: string,
    isFailed: boolean,
    outcome: ImportOutcome
): OutcomeMessages {
    // Plain stderr text of a successful run is not a problem.
    const stop = [outcome.stopErrorLead, outcome.stopError].filter(Boolean).join(' ');
    const problems = isFailed && stop ? [...outcome.problems, stop] : outcome.problems;
    const shown =
        isFailed && problems.length === 0 && outcome.lastError ? [outcome.lastError] : problems;
    const messages: OutcomeMessages = {};
    if (shown.length > 0) {
        messages.problem = `SFMC Data Loader ${runLabel} — what did not work: ${list(shown, outcome.moreProblems ?? 0)}`;
    }
    if (outcome.completed.length > 0) {
        messages.completed = `SFMC Data Loader ${runLabel} — what worked: ${list(outcome.completed, outcome.moreCompleted ?? 0)}`;
    }
    return messages;
}
