using System.Text.Json.Serialization;

namespace SpectrumViewer.Models;

/// <summary>
/// Konfiguracja analizatora widma — kontrakt z Frankiem, nie zmieniać nazw pól.
/// </summary>
public class SpectrumConfig
{
    [JsonPropertyName("center_hz")]
    public int CenterHz { get; set; } = 100_000_000; // 100 MHz domyślnie

    [JsonPropertyName("sample_rate_hz")]
    public int SampleRateHz { get; set; } = 10_000_000; // 10 MHz

    [JsonPropertyName("fft_size")]
    public int FftSize { get; set; } = 1024;
}

/// <summary>
/// Pojedynczy wykryty pik w widmie.
/// </summary>
public class Peak
{
    [JsonPropertyName("freq_hz")]
    public int FreqHz { get; set; }

    [JsonPropertyName("power_db")]
    public float PowerDb { get; set; }

    [JsonPropertyName("snr_db")]
    public float SnrDb { get; set; }
}

/// <summary>
/// Ramka widma wysyłana przez WebSocket — główny kontrakt danych z Frankiem.
/// Schemat nie zmienia się bez uzgodnienia.
/// </summary>
public class SpectrumFrame
{
    [JsonPropertyName("center_hz")]
    public int CenterHz { get; set; }

    [JsonPropertyName("sr_hz")]
    public int SrHz { get; set; }

    [JsonPropertyName("power_db")]
    public float[] PowerDb { get; set; } = [];

    [JsonPropertyName("noise_floor_db")]
    public float NoiseFloorDb { get; set; }

    [JsonPropertyName("peaks")]
    public List<Peak> Peaks { get; set; } = [];

    [JsonPropertyName("timestamp")]
    public double Timestamp { get; set; }
}

/// <summary>
/// Odpowiedź POST /spectrum/jammer/config z Pythona.
/// </summary>
public class ConfigResponse
{
    [JsonPropertyName("ok")]
    public bool Ok { get; set; }

    [JsonPropertyName("config")]
    public SpectrumConfig? Config { get; set; }

    [JsonPropertyName("error")]
    public string? Error { get; set; }
}