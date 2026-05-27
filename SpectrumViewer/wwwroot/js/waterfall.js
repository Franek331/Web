class WaterfallChart {
    constructor(canvasId, options = {}) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');

        this.maxRows = options.maxRows || 100;
        this.colorMap = options.colorMap || 'jet';
        this.minPower = options.minPower || -120;
        this.maxPower = options.maxPower || 0;

        this.rows = [];
        this.labels = [];

        this.pixelsPerBin = options.pixelsPerBin || 2;   // stała szerokość binu
        this.pixelsPerRow = options.pixelsPerRow || 2;

        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    resize() {
        const rect = this.canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;

        this.canvas.width = Math.floor(rect.width * dpr);
        this.canvas.height = Math.floor(rect.height * dpr);

        this.canvas.style.width = rect.width + 'px';
        this.canvas.style.height = rect.height + 'px';

        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.ctx.imageSmoothingEnabled = false;

        const cssHeight = rect.height;
        const newMaxRows = Math.floor(cssHeight / this.pixelsPerRow);
        if (newMaxRows !== this.maxRows) {
            this.maxRows = newMaxRows;
            if (this.rows.length > this.maxRows) {
                this.rows = this.rows.slice(0, this.maxRows);
                this.labels = this.labels.slice(0, this.maxRows);
            }
        }
        this.draw();
    }

    addFrame(powerDb, timestamp = Date.now()) {
        this.rows.unshift(powerDb);
        this.labels.unshift(new Date(timestamp * 1000).toLocaleTimeString());
        if (this.rows.length > this.maxRows) {
            this.rows.pop();
            this.labels.pop();
        }
        this.draw();
    }

    getColor(power) {
        const normalized = Math.max(0, Math.min(1, (power - this.minPower) / (this.maxPower - this.minPower)));
        if (this.colorMap === 'jet') return this.jetColor(normalized);
        if (this.colorMap === 'viridis') return this.viridisColor(normalized);
        if (this.colorMap === 'hot') return this.hotColor(normalized);
        return this.jetColor(normalized);
    }

    // kolory bez zmian
    jetColor(v) { /* ... */ }
    viridisColor(v) { /* ... */ }
    hotColor(v) { /* ... */ }

    draw() {
        const width = this.canvas.width / window.devicePixelRatio;
        const height = this.canvas.height / window.devicePixelRatio;

        // tło
        this.ctx.fillStyle = '#0a0c0f';
        this.ctx.fillRect(0, 0, width, height);

        if (this.rows.length === 0) return;
        const rowLength = this.rows[0].length;
        if (rowLength === 0) return;

        const binWidth = this.pixelsPerBin;                    // STAŁA szerokość
        const totalBinsWidth = rowLength * binWidth;           // całkowita szerokość wykresu
        const drawableBins = Math.min(rowLength, Math.floor(width / binWidth)); // ile binów zmieści się na ekranie

        let yPos = 0;
        for (let rowIdx = 0; rowIdx < this.rows.length; rowIdx++) {
            const row = this.rows[rowIdx];
            let xPos = 0;
            for (let binIdx = 0; binIdx < drawableBins; binIdx++) {
                const power = row[binIdx];
                this.ctx.fillStyle = this.getColor(power);
                this.ctx.fillRect(xPos, yPos, binWidth, this.pixelsPerRow);
                xPos += binWidth;
            }
            yPos += this.pixelsPerRow;
            if (yPos >= height) break;
        }

        // etykiety czasowe (jak wcześniej)
        const maxLabels = Math.min(this.labels.length, 10);
        if (maxLabels > 0) {
            const labelStep = height / maxLabels;
            this.ctx.font = '9px Share Tech Mono';
            this.ctx.textAlign = 'right';
            for (let i = 0; i < maxLabels; i++) {
                const text = this.labels[i];
                const y = labelStep * i + 12;
                const textWidth = this.ctx.measureText(text).width;
                const x = width - 5;
                this.ctx.fillStyle = 'rgba(10, 12, 15, 0.85)';
                this.ctx.fillRect(x - textWidth - 4, y - 10, textWidth + 8, 14);
                this.ctx.fillStyle = '#6b7f94';
                this.ctx.fillText(text, x, y);
            }
        }

        this.ctx.strokeStyle = '#2a3340';
        this.ctx.lineWidth = 1;
        this.ctx.strokeRect(0, 0, width, height);
    }
    clear() {
        this.rows = [];
        this.labels = [];
        this.draw();
    }

    setColorMap(mapName) {
        if (['jet', 'viridis', 'hot'].includes(mapName)) {
            this.colorMap = mapName;
            this.draw();
        }
    }
}