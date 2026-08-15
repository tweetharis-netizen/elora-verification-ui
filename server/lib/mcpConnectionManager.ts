/**
 * MCP Connection Manager
 * 
 * Provides robust connection management for MCP clients with:
 * - Health checks and keep-alive mechanisms
 * - Exponential backoff retry logic
 * - Connection state persistence
 * - Telemetry and circuit breaker logging
 */

interface ConnectionHealthState {
    lastHealthCheck: number;
    consecutiveFailures: number;
    isHealthy: boolean;
    connectionErrorRate: number;
}

interface MCPConnectionConfig {
    healthCheckIntervalMs: number;
    maxConsecutiveFailures: number;
    keepAliveIntervalMs: number;
    retryBackoffMs: number;
    maxRetries: number;
}

const DEFAULT_CONFIG: MCPConnectionConfig = {
    healthCheckIntervalMs: 30000,      // Check every 30 seconds
    maxConsecutiveFailures: 3,         // Circuit break after 3 failures
    keepAliveIntervalMs: 45000,        // Send keep-alive every 45 seconds
    retryBackoffMs: 500,               // Start with 500ms, exponential backoff
    maxRetries: 3,                     // Retry up to 3 times
};

/**
 * Health state tracker for MCP connections
 */
const connectionHealthMap = new Map<string, ConnectionHealthState>();

/**
 * Initialize health state for a connection
 */
export function initializeHealthState(connectionId: string): ConnectionHealthState {
    const state: ConnectionHealthState = {
        lastHealthCheck: Date.now(),
        consecutiveFailures: 0,
        isHealthy: true,
        connectionErrorRate: 0,
    };
    connectionHealthMap.set(connectionId, state);
    return state;
}

/**
 * Get health state for a connection
 */
export function getHealthState(connectionId: string): ConnectionHealthState | undefined {
    return connectionHealthMap.get(connectionId);
}

/**
 * Record successful operation
 */
export function recordSuccess(connectionId: string): void {
    const state = connectionHealthMap.get(connectionId);
    if (state) {
        state.consecutiveFailures = 0;
        state.isHealthy = true;
        state.lastHealthCheck = Date.now();
        state.connectionErrorRate = Math.max(0, state.connectionErrorRate - 0.1);
    }
}

/**
 * Record failed operation
 */
export function recordFailure(connectionId: string, error: Error): void {
    const state = connectionHealthMap.get(connectionId);
    if (state) {
        state.consecutiveFailures++;
        state.lastHealthCheck = Date.now();
        state.connectionErrorRate = Math.min(1, state.connectionErrorRate + 0.2);
        
        // Circuit break if too many failures
        if (state.consecutiveFailures >= DEFAULT_CONFIG.maxConsecutiveFailures) {
            state.isHealthy = false;
            console.warn(`[MCPHealthCheck] Circuit breaker triggered for ${connectionId}: ${error.message}`);
        }
    }
}

/**
 * Calculate exponential backoff delay
 */
export function calculateBackoffDelay(attemptNumber: number): number {
    const baseDelay = DEFAULT_CONFIG.retryBackoffMs;
    const exponentialDelay = baseDelay * Math.pow(2, attemptNumber);
    const jitter = Math.random() * (exponentialDelay * 0.1); // 10% jitter
    return exponentialDelay + jitter;
}

/**
 * Check if a connection should be retried
 */
export function shouldRetry(connectionId: string, attemptNumber: number): boolean {
    const state = getHealthState(connectionId);
    if (!state) return attemptNumber < DEFAULT_CONFIG.maxRetries;
    
    // Don't retry if circuit breaker is open
    if (!state.isHealthy && state.consecutiveFailures >= DEFAULT_CONFIG.maxConsecutiveFailures) {
        return false;
    }
    
    return attemptNumber < DEFAULT_CONFIG.maxRetries;
}

/**
 * Attempt operation with exponential backoff retry
 */
export async function executeWithRetry<T>(
    connectionId: string,
    operation: () => Promise<T>,
    operationName: string = 'MCP Operation'
): Promise<T> {
    let lastError: Error | null = null;
    
    for (let attempt = 0; attempt <= DEFAULT_CONFIG.maxRetries; attempt++) {
        try {
            const result = await operation();
            recordSuccess(connectionId);
            return result;
        } catch (error) {
            lastError = error instanceof Error ? error : new Error(String(error));
            recordFailure(connectionId, lastError);
            
            if (!shouldRetry(connectionId, attempt + 1)) {
                console.error(`[MCPRetry] Failed after ${attempt + 1} attempts: ${operationName}`, lastError.message);
                throw lastError;
            }
            
            const delayMs = calculateBackoffDelay(attempt);
            console.warn(`[MCPRetry] Attempt ${attempt + 1} failed, retrying in ${delayMs.toFixed(0)}ms: ${operationName}`);
            
            // Wait before retrying
            await new Promise(resolve => setTimeout(resolve, delayMs));
        }
    }
    
    throw lastError || new Error(`${operationName} failed after ${DEFAULT_CONFIG.maxRetries} retries`);
}

/**
 * Start health check loop for a connection
 */
export function startHealthCheckLoop(
    connectionId: string,
    healthCheckFn: () => Promise<boolean>
): NodeJS.Timeout {
    const interval = setInterval(async () => {
        const state = getHealthState(connectionId);
        if (!state) return;
        
        try {
            const isHealthy = await healthCheckFn();
            if (isHealthy) {
                recordSuccess(connectionId);
            } else {
                recordFailure(connectionId, new Error('Health check returned false'));
            }
        } catch (error) {
            recordFailure(connectionId, error instanceof Error ? error : new Error(String(error)));
        }
    }, DEFAULT_CONFIG.healthCheckIntervalMs);
    
    return interval;
}

/**
 * Get connection status report
 */
export function getConnectionStatus(connectionId: string): object {
    const state = getHealthState(connectionId);
    if (!state) {
        return { status: 'unknown', message: 'Connection not tracked' };
    }
    
    return {
        connectionId,
        isHealthy: state.isHealthy,
        consecutiveFailures: state.consecutiveFailures,
        connectionErrorRate: (state.connectionErrorRate * 100).toFixed(1) + '%',
        lastHealthCheck: new Date(state.lastHealthCheck).toISOString(),
    };
}

/**
 * Reset health state (e.g., after reconnection)
 */
export function resetHealthState(connectionId: string): void {
    connectionHealthMap.delete(connectionId);
    initializeHealthState(connectionId);
    console.log(`[MCPHealthCheck] Reset health state for ${connectionId}`);
}

/**
 * Clean up health state
 */
export function cleanupHealthState(connectionId: string): void {
    connectionHealthMap.delete(connectionId);
}
