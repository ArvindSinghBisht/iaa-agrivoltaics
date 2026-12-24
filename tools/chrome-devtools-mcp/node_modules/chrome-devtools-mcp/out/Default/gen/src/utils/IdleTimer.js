/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { MAX_SET_TIMEOUT_MS } from './duration.js';
/**
 * Calls `onIdle` when no tracked activity has run for `timeoutMs` (clamped to
 * {@link MAX_SET_TIMEOUT_MS}). The countdown is paused while an activity runs,
 * so a long activity is never cut off. `onIdle` must not throw.
 */
export class IdleTimer {
    #timeoutMs;
    #onIdle;
    #inFlight = 0;
    #timer;
    #disposed = false;
    constructor(options) {
        if (!Number.isInteger(options.timeoutMs) || options.timeoutMs <= 0) {
            throw new Error(`Invalid timeoutMs ${options.timeoutMs}. Expected a positive integer.`);
        }
        this.#timeoutMs = Math.min(MAX_SET_TIMEOUT_MS, options.timeoutMs);
        this.#onIdle = options.onIdle;
    }
    /**
     * Whether at least one tracked activity is currently running.
     */
    get hasActiveWork() {
        return this.#inFlight > 0;
    }
    /**
     * Starts or restarts the countdown unless an activity is running. The
     * underlying timer is unreferenced so it does not keep the Node.js event loop
     * alive on its own, but callers must still call {@link dispose} on shutdown
     * so `onIdle` cannot run while the event loop remains active.
     */
    schedule() {
        this.#clear();
        if (this.#inFlight > 0 || this.#disposed) {
            return;
        }
        this.#timer = setTimeout(() => {
            this.#timer = undefined;
            this.#onIdle();
        }, this.#timeoutMs);
        this.#timer.unref();
    }
    /**
     * Runs `activity` with the countdown paused and restarts the countdown when
     * the activity settles.
     */
    async track(activity) {
        this.#inFlight++;
        this.#clear();
        try {
            return await activity();
        }
        finally {
            this.#inFlight--;
            this.schedule();
        }
    }
    /**
     * Stops the countdown for good.
     */
    dispose() {
        this.#disposed = true;
        this.#clear();
    }
    #clear() {
        clearTimeout(this.#timer);
        this.#timer = undefined;
    }
}
//# sourceMappingURL=IdleTimer.js.map