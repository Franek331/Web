using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using SpectrumViewer.Models;
using SpectrumViewer.Services;

namespace SpectrumViewer.Controllers;

[Route("api/spectrum")]
[ApiController]
public class SpectrumController : ControllerBase
{
    private readonly SpectrumApiService _api;
    private readonly IConfiguration _config;
    private readonly ILogger<SpectrumController> _logger;

    public SpectrumController(
        SpectrumApiService api,
        IConfiguration config,
        ILogger<SpectrumController> logger)
    {
        _api = api;
        _config = config;
        _logger = logger;
    }

    // GET /api/spectrum/jammer/config
    [HttpGet("jammer/config")]
    public async Task<IActionResult> GetConfig()
    {
        var cfg = await _api.GetConfigAsync();
        if (cfg is null)
            return StatusCode(502, new { ok = false, error = "Python backend niedostępny" });
        return Ok(cfg);
    }

    // POST /api/spectrum/jammer/config
    [HttpPost("jammer/config")]
    public async Task<IActionResult> SetConfig([FromBody] SpectrumConfig config)
    {
        if (!ModelState.IsValid)
            return BadRequest(new { ok = false, error = "Nieprawidłowe dane konfiguracji" });

        var result = await _api.SetConfigAsync(config);
        if (!result.Ok)
            return StatusCode(500, result);
        return Ok(result);
    }

    // GET /api/spectrum/ws-proxy  (WebSocket upgrade)
    // Forwarduje połączenie WS do ws://localhost:8000/ws/spectrum/jammer
    [HttpGet("ws-proxy")]
    public async Task WebSocketProxy()
    {
        if (!HttpContext.WebSockets.IsWebSocketRequest)
        {
            HttpContext.Response.StatusCode = 400;
            return;
        }

        var pythonWsBase = _config["PythonBackend:WsUrl"]
                           ?? "ws://localhost:8000";
        var pythonUri = new Uri($"{pythonWsBase}/ws/spectrum/jammer");

        using var clientWs = await HttpContext.WebSockets.AcceptWebSocketAsync();
        using var pythonWs = new ClientWebSocket();

        try
        {
            await pythonWs.ConnectAsync(pythonUri, CancellationToken.None);
            _logger.LogInformation("WS proxy połączony z {Uri}", pythonUri);

            // Dwa kierunki równolegle — Python → przeglądarka (główny),
            // przeglądarka → Python (ignorujemy wiadomości, stream jednostronny)
            var cts = new CancellationTokenSource();

            var pythonToBrowser = ForwardAsync(pythonWs, clientWs, cts.Token);
            var browserToPython = DrainAsync(clientWs, cts.Token);

            await Task.WhenAny(pythonToBrowser, browserToPython);
            cts.Cancel();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "WS proxy rozłączony");
        }
        finally
        {
            if (clientWs.State == WebSocketState.Open)
                await clientWs.CloseAsync(
                    WebSocketCloseStatus.NormalClosure, "proxy end", CancellationToken.None);
        }
    }

    // Przesyła wiadomości z src do dst
    private static async Task ForwardAsync(
        WebSocket src, WebSocket dst, CancellationToken ct)
    {
        var buf = new byte[1024 * 64];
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

    // Odbiera i ignoruje wiadomości od klienta (stream jednostronny wg spec)
    private static async Task DrainAsync(WebSocket ws, CancellationToken ct)
    {
        var buf = new byte[256];
        while (!ct.IsCancellationRequested && ws.State == WebSocketState.Open)
        {
            var result = await ws.ReceiveAsync(buf, ct);
            if (result.MessageType == WebSocketMessageType.Close) break;
        }
    }
}