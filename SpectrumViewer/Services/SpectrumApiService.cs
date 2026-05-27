using System.Text;
using System.Text.Json;
using SpectrumViewer.Models;

namespace SpectrumViewer.Services;

/// <summary>
/// Proxy do Python FastAPI na porcie 8000.
/// Obsługuje GET/POST /spectrum/jammer/config.
/// </summary>
public class SpectrumApiService
{
    private readonly HttpClient _http;
    private readonly ILogger<SpectrumApiService> _logger;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public SpectrumApiService(HttpClient http, ILogger<SpectrumApiService> logger)
    {
        _http = http;
        _logger = logger;
    }

    public async Task<SpectrumConfig?> GetConfigAsync()
    {
        try
        {
            var resp = await _http.GetAsync("/spectrum/jammer/config");
            resp.EnsureSuccessStatusCode();
            var json = await resp.Content.ReadAsStringAsync();
            return JsonSerializer.Deserialize<SpectrumConfig>(json, JsonOpts);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Błąd pobierania konfiguracji z Pythona");
            return null;
        }
    }

    public async Task<ConfigResponse> SetConfigAsync(SpectrumConfig config)
    {
        try
        {
            var body = JsonSerializer.Serialize(config, JsonOpts);
            var content = new StringContent(body, Encoding.UTF8, "application/json");
            var resp = await _http.PostAsync("/spectrum/jammer/config", content);
            var json = await resp.Content.ReadAsStringAsync();
            return JsonSerializer.Deserialize<ConfigResponse>(json, JsonOpts)
                   ?? new ConfigResponse { Ok = false, Error = "Pusta odpowiedź" };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Błąd ustawiania konfiguracji w Pythonie");
            return new ConfigResponse { Ok = false, Error = ex.Message };
        }
    }
}