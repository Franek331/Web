using SpectrumViewer.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllersWithViews();

var pythonBase = builder.Configuration["PythonBackend:HttpUrl"] ?? "http://localhost:8000";
builder.Services.AddHttpClient<SpectrumApiService>(client =>
{
    client.BaseAddress = new Uri(pythonBase);
    client.Timeout = TimeSpan.FromSeconds(5);
});

builder.Services.AddSingleton<SpectrumWsHandler>();

var app = builder.Build();

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Home/Error");
    app.UseHsts();
}

app.UseStaticFiles();
app.UseRouting();

app.UseWebSockets(new WebSocketOptions
{
    KeepAliveInterval = TimeSpan.FromSeconds(20)
});

// WebSocket proxy — forward do Python FastAPI
app.MapGet("/ws/spectrum/jammer", async context =>
{
    if (!context.WebSockets.IsWebSocketRequest)
    {
        context.Response.StatusCode = 400;
        return;
    }
    var handler = context.RequestServices.GetRequiredService<SpectrumWsHandler>();
    await handler.HandleAsync(context);
});

//builder.Services.AddHttpClient("LoraClient", client =>
//{
//    client.BaseAddress = new Uri("http://192.168.1.13:5003");
//    client.Timeout = TimeSpan.FromSeconds(10);
//});

app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Home}/{action=Index}/{id?}");

app.Run();