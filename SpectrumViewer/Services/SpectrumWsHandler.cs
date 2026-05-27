using System.Net.WebSockets;

namespace SpectrumViewer.Services;

/// <summary>
/// Handler WebSocket — forwarduje połączenia do Python FastAPI.
/// Rejestrowany jako singleton i mapowany na /ws/spectrum/jammer.
/// </summary>
public class SpectrumWsHandler
{
    private readonly IConfiguration _config;
    private readonly ILogger<SpectrumWsHandler> _logger;

    public SpectrumWsHandler(IConfiguration config, ILogger<SpectrumWsHandler> logger)
    {
        _config = config;
        _logger = logger;
    }

    public async Task HandleAsync(HttpContext context)
    {
        var pythonWsBase = _config["PythonBackend:WsUrl"] ?? "ws://localhost:8000";
        var pythonUri = new Uri($"{pythonWsBase}/ws/spectrum/jammer");

        using var browserWs = await context.WebSockets.AcceptWebSocketAsync();
        using var pythonWs = new ClientWebSocket();

        try
        {
            await pythonWs.ConnectAsync(pythonUri, CancellationToken.None);
            _logger.LogInformation("WS proxy połączony → {Uri}", pythonUri);

            using var cts = new CancellationTokenSource();

            var t1 = ForwardAsync(pythonWs, browserWs, cts.Token);
            var t2 = DrainAsync(browserWs, cts.Token);

            await Task.WhenAny(t1, t2);
            cts.Cancel();

            _logger.LogInformation("WS proxy zakończony");
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "WS proxy błąd: {Msg}", ex.Message);
        }
        finally
        {
            if (browserWs.State == WebSocketState.Open)
            {
                try
                {
                    await browserWs.CloseAsync(
                        WebSocketCloseStatus.NormalClosure,
                        "proxy end",
                        CancellationToken.None);
                }
                catch { /* ignoruj błędy zamknięcia */ }
            }
        }
    }

    private static async Task ForwardAsync(
        WebSocket src, WebSocket dst, CancellationToken ct)
    {
        var buf = new byte[65536]; // 64 KB — wystarczy na 1024 floatów JSON
        try
        {
            while (!ct.IsCancellationRequested
                   && src.State == WebSocketState.Open
                   && dst.State == WebSocketState.Open)
            {
                var result = await src.ReceiveAsync(buf, ct);
                if (result.MessageType == WebSocketMessageType.Close) break;

                await dst.SendAsync(
                    buf.AsMemory(0, result.Count),
                    result.MessageType,
                    result.EndOfMessage,
                    ct);
            }
        }
        catch (OperationCanceledException) { }
        catch (WebSocketException) { }
    }

    // Strumień jest jednostronny (spec) — odbieramy i ignorujemy wiadomości od przeglądarki
    private static async Task DrainAsync(WebSocket ws, CancellationToken ct)
    {
        var buf = new byte[256];
        try
        {
            while (!ct.IsCancellationRequested && ws.State == WebSocketState.Open)
            {
                var result = await ws.ReceiveAsync(buf, ct);
                if (result.MessageType == WebSocketMessageType.Close) break;
            }
        }
        catch (OperationCanceledException) { }
        catch (WebSocketException) { }
    }
}