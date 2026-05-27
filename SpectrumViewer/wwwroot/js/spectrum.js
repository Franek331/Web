/**
 * Spectrum Analyzer Frontend
 * - Chart.js for real-time spectrum visualization
 * - WebSocket for SpectrumFrame streaming from Python backend
 * - Config management via REST
 */

class SpectrumAnalyzer {
    constructor() {
        // Get initial config from data attributes
        const script = document.currentScript;
        this.initialCenter = parseInt(script.dataset.center);
        this.initialSr = parseInt(script.dataset.sr);
        this.initialFft = parseInt(script.dataset.fft);

        // Current state
        this.config = {
            center_hz: this.initialCenter,
            sample_rate_hz: this.initialSr,
            fft_size: this.initialFft
        };

        this.currentFrame = null;
        this.frameCount = 0;
        this.fpsTimestamp = Date.now();

        // UI Elements
        this.canvas = document.getElementById('spectrum-canvas');
        this.peaksList = document.getElementById('peaks-list');
        this.configForm = document.getElementById('config-form');
        this.btnApply = document.getElementById('btn-apply');
        this.configStatus = document.getElementById('config-status');

        this.wsDot = document.getElementById('ws-dot');
        this.wsLabel = document.getElementById('ws-label');

        // Chart.js setup
        this.chart = null;
        this.initChart();

        // WebSocket
        this.ws = null;
        this.wsReconnectAttempts = 0;
        this.wsReconnectMax = 10;
        this.wsReconnectDelay = 1000;

        // Event listeners
        this.configForm.addEventListener('submit', (e) => this.handleConfigSubmit(e));
        document.getElementById('cfg-center').addEventListener('input', (e) => this.updateHints());
        document.getElementById('cfg-sr').addEventListener('input', (e) => this.updateHints());

        // Start
        this.connectWebSocket();
    }

    initChart() {
        const ctx = this.canvas.getContext('2d');

        // Generate frequency labels for X-axis
        const labels = this.generateFreqLabels();

        this.chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Power Spectrum',
                    data: new Array(this.config.fft_size).fill(-120),
                    borderColor: '#00e5ff',
                    backgroundColor: 'rgba(0, 229, 255, 0.08)',
                    borderWidth: 1.5,
                    pointRadius: 0,
                    pointHoverRadius: 0,
                    fill: true,
                    tension: 0,
                    segment: {
                        borderColor: (ctx) => {
                            const value = ctx.p1DataIndex !== undefined
                                ? this.currentFrame?.power_db[ctx.p1DataIndex] ?? -120
                                : -120;
                            // Color peaks differently
                            if (value > -60) return '#ff6b35';
                            if (value > -80) return '#ff9f6b';
                            return '#00e5ff';
                        }
                    }
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                animation: { duration: 0 },
                interaction: { mode: 'nearest', intersect: false },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        enabled: true,
                        backgroundColor: 'rgba(10, 12, 15, 0.9)',
                        titleColor: '#00e5ff',
                        bodyColor: '#c8d4e0',
                        borderColor: '#1e2530',
                        borderWidth: 1,
                        padding: 8,
                        titleFont: { family: "'Share Tech Mono', monospace", size: 11 },
                        bodyFont: { family: "'Share Tech Mono', monospace", size: 12 },
                        callbacks: {
                            title: (ctx) => {
                                const idx = ctx[0].dataIndex;
                                const freq = this.getFrequencyAtIndex(idx);
                                return `${(freq / 1e6).toFixed(3)} MHz`;
                            },
                            label: (ctx) => {
                                return `${ctx.parsed.y.toFixed(1)} dBFS`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        type: 'linear',
                        position: 'bottom',
                        min: this.getFrequencyAtIndex(0),
                        max: this.getFrequencyAtIndex(this.config.fft_size - 1),
                        ticks: {
                            callback: (value) => `${(value / 1e6).toFixed(0)}M`,
                            color: '#6b7f94',
                            font: { family: "'Share Tech Mono', monospace", size: 11 },
                            maxTicksLimit: 8,
                            stepSize: this.config.sample_rate_hz / 4
                        },
                        grid: {
                            color: '#1e2530',
                            drawBorder: true,
                            borderColor: '#2a3340'
                        }
                    },
                    y: {
                        min: -120,
                        max: 0,
                        ticks: {
                            callback: (value) => `${value}`,
                            color: '#6b7f94',
                            font: { family: "'Share Tech Mono', monospace", size: 11 },
                            stepSize: 20
                        },
                        grid: {
                            color: '#1e2530',
                            drawBorder: true,
                            borderColor: '#2a3340'
                        }
                    }
                }
            }
        });

        // Resize chart when window resizes
        window.addEventListener('resize', () => {
            this.chart.resize();
        });
    }

    generateFreqLabels() {
        const labels = [];
        for (let i = 0; i < this.config.fft_size; i++) {
            labels.push(this.getFrequencyAtIndex(i));
        }
        return labels;
    }

    getFrequencyAtIndex(idx) {
        const halfSpan = this.config.sample_rate_hz / 2;
        return this.config.center_hz - halfSpan + (idx / this.config.fft_size) * this.config.sample_rate_hz;
    }

    connectWebSocket() {
        const wsProtocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
        const wsUrl = `${wsProtocol}://${window.location.host}/ws/spectrum/jammer`;

        console.log(`[WS] Connecting to ${wsUrl}`);
        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
            console.log('[WS] Connected');
            this.wsReconnectAttempts = 0;
            this.updateWsStatus(true);
        };

        this.ws.onmessage = (event) => {
            try {
                const frame = JSON.parse(event.data);
                this.handleSpectrumFrame(frame);
            } catch (err) {
                console.error('[WS] JSON parse error:', err);
            }
        };

        this.ws.onerror = (err) => {
            console.error('[WS] Error:', err);
            this.updateWsStatus(false);
        };

        this.ws.onclose = () => {
            console.log('[WS] Disconnected');
            this.updateWsStatus(false);
            this.attemptReconnect();
        };
    }

    attemptReconnect() {
        if (this.wsReconnectAttempts < this.wsReconnectMax) {
            this.wsReconnectAttempts++;
            const delay = this.wsReconnectDelay * Math.pow(1.5, this.wsReconnectAttempts - 1);
            console.log(`[WS] Reconnect attempt ${this.wsReconnectAttempts} in ${delay}ms`);
            setTimeout(() => this.connectWebSocket(), delay);
        } else {
            console.error('[WS] Max reconnect attempts reached');
        }
    }

    updateWsStatus(connected) {
        if (connected) {
            this.wsDot.className = 'status-dot connected';
            this.wsLabel.textContent = 'CONNECTED';
        } else {
            this.wsDot.className = 'status-dot error';
            this.wsLabel.textContent = 'DISCONNECTED';
        }
    }

    handleSpectrumFrame(frame) {
        this.currentFrame = frame;
        this.frameCount++;

        // Update config from frame (in case it changed on Python side)
        if (frame.center_hz !== this.config.center_hz ||
            frame.sr_hz !== this.config.sample_rate_hz) {
            this.config.center_hz = frame.center_hz;
            this.config.sample_rate_hz = frame.sr_hz;
            this.updateChart();
        }

        // Update chart data
        this.chart.data.datasets[0].data = frame.power_db.map((v, i) => ({
            x: this.getFrequencyAtIndex(i),
            y: v
        }));

        this.chart.update('none'); // No animation

        // Update metadata
        document.getElementById('meta-center').textContent = `${(frame.center_hz / 1e6).toFixed(2)} MHz`;
        document.getElementById('meta-span').textContent = `${(frame.sr_hz / 1e6).toFixed(2)} MHz`;
        document.getElementById('meta-noise').textContent = `${frame.noise_floor_db.toFixed(1)} dBFS`;

        // Update peaks
        this.renderPeaks(frame.peaks);
        document.getElementById('meta-peaks').textContent = frame.peaks.length;

        // Update FPS
        this.updateFps();
    }

    updateChart() {
        // Rebuild chart with new frequency range
        this.chart.data.labels = this.generateFreqLabels();

        // Update X-axis scale
        const halfSpan = this.config.sample_rate_hz / 2;
        this.chart.options.scales.x.min = this.config.center_hz - halfSpan;
        this.chart.options.scales.x.max = this.config.center_hz + halfSpan;
        this.chart.options.scales.x.ticks.stepSize = this.config.sample_rate_hz / 4;

        this.chart.update();
    }

    renderPeaks(peaks) {
        if (peaks.length === 0) {
            this.peaksList.innerHTML = '<div class="peaks-empty">Brak wykrytych pików</div>';
            return;
        }

        // Sort by power descending, show top 10
        const topPeaks = peaks
            .sort((a, b) => b.power_db - a.power_db)
            .slice(0, 10);

        this.peaksList.innerHTML = topPeaks.map(peak => `
            <div class="peak-item">
                <span class="peak-freq">${(peak.freq_hz / 1e6).toFixed(3)} MHz</span>
                <span class="peak-power">${peak.power_db.toFixed(1)} dBFS</span>
                <span class="peak-snr">${peak.snr_db.toFixed(1)} dB SNR</span>
            </div>
        `).join('');
    }

    updateFps() {
        const now = Date.now();
        const elapsed = (now - this.fpsTimestamp) / 1000;
        if (elapsed >= 1) {
            const fps = Math.round(this.frameCount / elapsed);
            document.getElementById('meta-fps').textContent = fps;
            this.frameCount = 0;
            this.fpsTimestamp = now;
        }
    }

    updateHints() {
        const center = parseInt(document.getElementById('cfg-center').value) || 0;
        const sr = parseInt(document.getElementById('cfg-sr').value) || 0;
        document.getElementById('hint-center').textContent = `${(center / 1e6).toFixed(2)} MHz`;
        document.getElementById('hint-sr').textContent = `${(sr / 1e6).toFixed(2)} MHz`;
    }

    async handleConfigSubmit(e) {
        e.preventDefault();

        const newConfig = {
            center_hz: parseInt(document.getElementById('cfg-center').value),
            sample_rate_hz: parseInt(document.getElementById('cfg-sr').value),
            fft_size: parseInt(document.getElementById('cfg-fft').value)
        };

        // Validate
        if (newConfig.center_hz < 1e6 || newConfig.sample_rate_hz < 1e6) {
            this.showConfigStatus('Nieprawidłowe wartości', false);
            return;
        }

        this.btnApply.classList.add('loading');

        try {
            const resp = await fetch('/api/spectrum/jammer/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newConfig)
            });

            const data = await resp.json();

            if (data.ok) {
                this.config = newConfig;
                this.showConfigStatus('Zastosowano ✓', true);
                this.updateChart();
            } else {
                this.showConfigStatus(`Błąd: ${data.error || 'unknown'}`, false);
            }
        } catch (err) {
            console.error('[CONFIG] Error:', err);
            this.showConfigStatus(`Błąd sieci: ${err.message}`, false);
        } finally {
            this.btnApply.classList.remove('loading');
        }
    }

    showConfigStatus(msg, ok) {
        this.configStatus.textContent = msg;
        this.configStatus.className = 'config-status ' + (ok ? 'ok' : 'error');
        setTimeout(() => {
            this.configStatus.textContent = '';
            this.configStatus.className = 'config-status';
        }, 3000);
    }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.analyzer = new SpectrumAnalyzer();
});