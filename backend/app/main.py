from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.v1.endpoints.scanner import router as scanner_router

def create_app() -> FastAPI:
    app = FastAPI(
        title="Stokio Market Intelligence API",
        description="Algorithmic Quantitative Scanner and Risk Assessment Engine for NSE Stocks",
        version="1.0.0"
    )

    # Enable CORS for Angular frontend
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(scanner_router, prefix="/api/v1")

    @app.get("/health")
    def health_check():
        return {"status": "ok", "platform": "Stokio"}

    return app

app = create_app()

