using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using TypeSafeAgentRpc.Hubs;
using TypeSafeAgentRpc.Services;

var builder = WebApplication.CreateBuilder(args);

const string SecretKey = "TypeSafeAgentRpc_Super_Secret_Key_For_Demo_Purpose_2026";

// ── 1. Register Services & Protocols ─────────────────────────────────────
builder.Services.AddSingleton<UserService>();
builder.Services.AddSingleton<ToolRegistryService>();
builder.Services.AddSingleton<AgentSessionManager>();
builder.Services.AddSingleton<MeaiChatClientFactory>();

// SignalR with MessagePack binary serialization protocol + JSON protocol fallback
builder.Services.AddSignalR()
    .AddMessagePackProtocol();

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
    Service = "TypeSafeAgentRpc Enterprise Backend API",
    Status = "Healthy",
    Hub = "/agent-hub",
    Playground = "/agent-playground"
}));

// ── 4. Agent Playground Endpoint (Swagger for Agents) ─────────────────────
app.MapGet("/agent-playground", (ToolRegistryService registry) =>
{
    var tools = registry.GetAllTools().Values.Select(t => new
    {
        ToolName = t.ToolName,
        Description = t.Description,
        RequiredRole = string.IsNullOrEmpty(t.RequiredRole) ? "Public (None)" : t.RequiredRole,
        Parameters = t.Parameters.Select(p => new
        {
            Name = p.Name,
            Type = p.ParameterType.Name,
            IsOptional = p.HasDefaultValue
        })
    });

    return Results.Ok(new
    {
        Title = "TypeSafeAgentRpc Agent Playground",
        Version = "1.0.0",
        RegisteredToolsCount = registry.GetAllTools().Count,
        Tools = tools
    });
});

app.MapGet("/agent-types.ts", () => Results.Content(TypeSafeAgentRpc.Generated.AgentTypeScriptMetadata.GeneratedTypeScript, "text/plain"));

app.MapHub<AgentHub>("/agent-hub");

Console.WriteLine("🚀 TypeSafeAgentRpc Enterprise Backend running on http://localhost:5000");
Console.WriteLine("🛠️ Agent Playground (Swagger for Agents) available at http://localhost:5000/agent-playground");
app.Run("http://localhost:5000");
