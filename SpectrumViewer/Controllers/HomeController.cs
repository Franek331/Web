using Microsoft.AspNetCore.Mvc;
using SpectrumViewer.Models;
using SpectrumViewer.Services;

namespace SpectrumViewer.Controllers;

/// <summary>
/// MVC controller — renderuje widok analizatora widma.
/// </summary>
public class HomeController : Controller
{
    private readonly SpectrumApiService _api;

    public HomeController(SpectrumApiService api)
    {
        _api = api;
    }

    public async Task<IActionResult> Index()
    {
        // Pobierz aktualną konfigurację z Pythona przy inicjalizacji
        var config = await _api.GetConfigAsync() ?? new SpectrumConfig();
        return View(config);
    }
}