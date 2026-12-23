from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError


STATUS_ERROR_CODES: dict[int, str] = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    409: "CONFLICT",
    413: "PAYLOAD_TOO_LARGE",
    415: "UNSUPPORTED_MEDIA_TYPE",
    422: "VALIDATION_ERROR",
    503: "SERVICE_UNAVAILABLE",
}


def register_exception_handlers(app: FastAPI) -> None:
    """[INTEGRATION NOTE - FRONTEND]
    Format standar seluruh respons error API:
    ```json
    {
      "error_code": "FORBIDDEN",
      "detail": "Pesan error yang ramah ditampilkan ke pengguna",
      "errors": [ ... ] // hanya muncul pada 422 VALIDATION_ERROR
    }
    ```
    Key `detail` tetap dipertahankan agar 100% kompatibel dengan standar FastAPI.
    """

    @app.exception_handler(HTTPException)
    async def _http_exception_handler(
        _request: Request, exc: HTTPException
    ) -> JSONResponse:
        code = STATUS_ERROR_CODES.get(exc.status_code, f"HTTP_{exc.status_code}")
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error_code": code,
                "detail": exc.detail,
            },
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def _validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        cleaned_errors = []
        for err in exc.errors():
            loc = ".".join(str(part) for part in err.get("loc", ()))
            cleaned_errors.append(
                {
                    "field": loc,
                    "message": err.get("msg", "Invalid input"),
                    "type": err.get("type", "value_error"),
                }
            )
        first_msg = (
            cleaned_errors[0]["message"]
            if cleaned_errors
            else "Data input tidak valid"
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "error_code": "VALIDATION_ERROR",
                "detail": first_msg,
                "errors": cleaned_errors,
            },
        )

    @app.exception_handler(IntegrityError)
    async def _integrity_error_handler(
        _request: Request, _exc: IntegrityError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={
                "error_code": "CONFLICT",
                "detail": "Terjadi konflik integritas data di database",
            },
        )

    @app.exception_handler(SQLAlchemyError)
    async def _sqlalchemy_error_handler(
        _request: Request, _exc: SQLAlchemyError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "error_code": "DATABASE_ERROR",
                "detail": "Layanan database sementara tidak tersedia",
            },
        )
