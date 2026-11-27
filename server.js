require("dotenv").config();

const path = require("node:path");
const express = require("express");

const MAX_CITY_LENGTH = 120;
const REQUEST_TIMEOUT_MS = 10_000;

const errors = {
  CITY_REQUIRED: [400, "Digite o nome de uma cidade."],
  CITY_INVALID: [400, "Digite um nome de cidade válido, com até 120 caracteres."],
  CITY_NOT_FOUND: [404, "Cidade não encontrada. Verifique o nome e tente novamente."],
  RATE_LIMITED: [429, "Muitas consultas no momento. Aguarde um pouco e tente novamente."],
  SERVICE_UNAVAILABLE: [503, "O serviço de clima está indisponível. Tente novamente mais tarde."],
  UPSTREAM_TIMEOUT: [504, "A consulta demorou mais que o esperado. Tente novamente."],
  INVALID_WEATHER_DATA: [502, "Não foi possível obter os dados completos do clima. Tente novamente."],
};

function sendError(response, code) {
  const [status, message] = errors[code];
  return response.status(status).json({ error: message, code });
}

function validateCity(value) {
  if (value == null || (typeof value === "string" && !value.trim())) {
    return { errorCode: "CITY_REQUIRED" };
  }

  if (typeof value !== "string") {
    return { errorCode: "CITY_INVALID" };
  }

  const city = value.trim();

  if (city.length > MAX_CITY_LENGTH || /[\u0000-\u001f\u007f]/.test(city)) {
    return { errorCode: "CITY_INVALID" };
  }

  return { city };
}

function isValidWeatherData(data) {
  const condition = data?.weather?.[0];

  return (
    typeof data?.name === "string" && data.name.trim().length > 0 &&
    Array.isArray(data?.weather) &&
    Number.isFinite(data?.main?.temp) &&
    Number.isFinite(data?.main?.humidity) &&
    data.main.humidity >= 0 && data.main.humidity <= 100 &&
    typeof condition?.description === "string" &&
    condition.description.trim().length > 0 &&
    Number.isFinite(data?.wind?.speed) && data.wind.speed >= 0
  );
}

async function requestWeather(city, { apiKey, fetchImpl, timeoutMs }) {
  const url = new URL("https://api.openweathermap.org/data/2.5/weather");
  url.searchParams.set("q", city);
  url.searchParams.set("units", "metric");
  url.searchParams.set("lang", "pt_br");
  url.searchParams.set("appid", apiKey);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const apiResponse = await fetchImpl(url, { signal: controller.signal });

    if (!apiResponse.ok) {
      // O corpo de erro não será lido; encerra a transferência antes de responder.
      controller.abort();

      if (apiResponse.status === 404) {
        return { errorCode: "CITY_NOT_FOUND" };
      }

      if (apiResponse.status === 429) {
        return { errorCode: "RATE_LIMITED" };
      }

      return { errorCode: "SERVICE_UNAVAILABLE" };
    }

    let data;

    try {
      data = await apiResponse.json();
    } catch (error) {
      if (controller.signal.aborted) {
        throw error;
      }

      return { errorCode: "INVALID_WEATHER_DATA" };
    }

    if (controller.signal.aborted) {
      return { errorCode: "UPSTREAM_TIMEOUT" };
    }

    return isValidWeatherData(data)
      ? { data }
      : { errorCode: "INVALID_WEATHER_DATA" };
  } catch {
    return {
      errorCode: controller.signal.aborted
        ? "UPSTREAM_TIMEOUT"
        : "SERVICE_UNAVAILABLE",
    };
  } finally {
    clearTimeout(timer);
  }
}

function createApp({
  fetchImpl = globalThis.fetch,
  apiKey = process.env.OPENWEATHER_API_KEY,
  timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  const app = express();
  const configuredApiKey = typeof apiKey === "string" ? apiKey.trim() : "";

  app.use(express.static(path.join(__dirname, "public")));

  app.get("/api/weather", async (request, response) => {
    try {
      const { city, errorCode } = validateCity(request.query.city);

      if (errorCode) {
        return sendError(response, errorCode);
      }

      if (!configuredApiKey || /^sua_chave_/i.test(configuredApiKey)) {
        return sendError(response, "SERVICE_UNAVAILABLE");
      }

      const result = await requestWeather(city, {
        apiKey: configuredApiKey,
        fetchImpl,
        timeoutMs,
      });

      if (result.errorCode) {
        return sendError(response, result.errorCode);
      }

      return response.json(result.data);
    } catch {
      return sendError(response, "SERVICE_UNAVAILABLE");
    }
  });

  return app;
}

if (require.main === module) {
  const port = process.env.PORT || 3000;

  createApp().listen(port, () => {
    console.log(`Servidor disponível em http://localhost:${port}`);
  });
}

module.exports = { createApp };
