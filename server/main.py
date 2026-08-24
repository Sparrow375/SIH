"""
PrivacyLens - FastAPI Application Entry Point
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from server.config import config
from server.api.analyze import router as analyze_router
from server.api.health import router as health_router
from server.api.benchmark import router as benchmark_router

app = FastAPI(
    title="PrivacyLens VLM Server",
    description="Privacy-Preserving Vision Agent Server-Side Processing Pipeline",
    version="1.0.0"
)

# Allow Chrome Extension & Localhost origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register API Routers
app.include_router(health_router, prefix="/api", tags=["Health"])
app.include_router(analyze_router, prefix="/api", tags=["Analysis"])
app.include_router(benchmark_router, prefix="/api", tags=["Benchmark"])

@app.get("/")
async def root():
    return {
        "project": "PrivacyLens",
        "status": "online",
        "endpoints": {
            "health": "/api/health",
            "analyze": "/api/analyze",
            "benchmark": "/api/benchmark/evaluate"
        }
    }

if __name__ == "__main__":
    import uvicorn
    print(f"🚀 Starting PrivacyLens VLM Server on http://{config.HOST}:{config.PORT}")
    uvicorn.run("server.main:app", host=config.HOST, port=config.PORT, reload=True)
