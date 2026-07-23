using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using TypeSafeAgentRpc.Hubs;
using TypeSafeAgentRpc.Services;

var builder = WebApplication.CreateBuilder(args);

// Secret key for PoC JWT validation (must match mock JWT generator in demo frontend)
const string SecretKey = "TypeSafeAgentRpc_Super_Secret_Key_For_Demo_Purpose_2026";

// ── 1. Services Configuration ─────────────────────────────────────────────
builder.Services.AddSingleton<UserService>();
builder.Services.AddSingleton<ToolRegistryService>();
builder.Services.AddSignalR();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.WithOrigins("http://localhost:3000", "https://localhost:3000")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

// ── 2. JWT Authentication with SignalR Query String Extractor ────────────
// WebSockets spec forbids custom HTTP headers during connection handshake.
// Therefore, SignalR sends tokens in the query string (`access_token=...`).
// The OnMessageReceived event intercepts this and binds it to context.Token.

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.RequireHttpsMetadata = false;
        options.SaveToken = true;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(SecretKey)),
            ValidateIssuer = false,
            ValidateAudience = false,
            ClockSkew = TimeSpan.Zero,
            RoleClaimType = ClaimTypes.Role
        };

        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;

                if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/agent-hub"))
                {
                    context.Token = accessToken;
                }
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization();

var app = builder.Build();

// ── 3. Pipeline Configuration ──────────────────────────────────────────────
app.UseRouting();
app.UseCors("AllowFrontend");
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/", () => Results.Ok(new
{
    Service = "TypeSafeAgentRpc Backend API",
    Status = "Healthy",
    Hub = "/agent-hub"
}));

app.MapHub<AgentHub>("/agent-hub");

Console.WriteLine("🚀 TypeSafeAgentRpc Backend running on http://localhost:5000");
app.Run("http://localhost:5000");
