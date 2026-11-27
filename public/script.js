"use strict";

const weatherEndpoint = "/api/weather";
const maxCityLength = 120;
const requestTimeoutMs = 12_000;

const errorMessages = Object.freeze({
  CITY_REQUIRED: "Digite o nome de uma cidade.",
  CITY_INVALID: "Digite um nome de cidade com até 120 caracteres.",
  CITY_NOT_FOUND: "Cidade não encontrada. Confira o nome ou inclua o país, como São Luís, BR.",
  RATE_LIMITED: "Muitas consultas no momento. Aguarde um pouco e tente novamente.",
  SERVICE_UNAVAILABLE: "O serviço de clima está indisponível no momento. Tente novamente mais tarde.",
  UPSTREAM_TIMEOUT: "O serviço de clima demorou para responder. Tente novamente.",
  REQUEST_TIMEOUT: "A consulta demorou mais que o esperado. Verifique sua conexão e tente novamente.",
  INVALID_WEATHER_DATA: "Não foi possível confirmar os dados do clima. Tente novamente em instantes.",
  NETWORK_ERROR: "Não foi possível conectar. Verifique sua conexão e tente novamente.",
  OFFLINE: "Você está sem conexão. Conecte-se à internet e tente novamente.",
});

const searchForm = document.getElementById("searchForm");
const cityInput = document.getElementById("city");
const cityHint = document.getElementById("cityHint");
const cityError = document.getElementById("cityError");
const searchBtn = document.getElementById("searchBtn");
const buttonText = document.getElementById("buttonText");
const statusMessage = document.getElementById("statusMessage");
const initialWeather = document.getElementById("initialWeather");
const loadingWeather = document.getElementById("loadingWeather");
const loadingCity = document.getElementById("loadingCity");
const weatherBox = document.getElementById("weatherBox");
const cityName = document.getElementById("cityName");
const temp = document.getElementById("temp");
const desc = document.getElementById("desc");
const humidity = document.getElementById("humidity");
const wind = document.getElementById("wind");
const icon = document.getElementById("icon");
const iconFallback = document.getElementById("iconFallback");
const weatherUpdated = document.getElementById("weatherUpdated");
const updateConfirmation = document.getElementById("updateConfirmation");
const previousResultNotice = document.getElementById("previousResultNotice");

let isRequestInProgress = false;
let lastWeather = null;

class WeatherRequestError extends Error {
  constructor(code) {
    super(errorMessages[code] || errorMessages.SERVICE_UNAVAILABLE);
    this.name = "WeatherRequestError";
    this.code = code;
  }
}

function setLoading(isLoading) {
  isRequestInProgress = isLoading;
  searchBtn.disabled = isLoading;
  searchBtn.classList.toggle("loading", isLoading);
  buttonText.textContent = isLoading ? "Buscando…" : "Pesquisar";
  cityInput.readOnly = isLoading;
  searchForm.setAttribute("aria-busy", String(isLoading));
  weatherBox.setAttribute("aria-busy", String(isLoading));
  loadingWeather.hidden = !isLoading;
  initialWeather.hidden = isLoading || Boolean(lastWeather);
  weatherBox.hidden = isLoading || !lastWeather;

  if (isLoading) updateConfirmation.hidden = true;
}

function setStatus(message = "", type = "", isVisible = false) {
  statusMessage.textContent = message;
  const classes = ["status-message"];
  if (type) classes.push(type);
  if (!isVisible) classes.push("sr-only");
  statusMessage.className = classes.join(" ");
}

function setCityError(message = "") {
  cityError.textContent = message;
  cityError.hidden = !message;
  cityHint.hidden = Boolean(message);
  cityInput.setAttribute("aria-invalid", String(Boolean(message)));
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatWindSpeed(speed) {
  return Math.round(speed * 3.6) + " km/h";
}

function formatObservationTime(timestamp) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "";

  const observedAt = new Date(timestamp * 1000);
  if (!Number.isFinite(observedAt.getTime())) return "";

  const formatted = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(observedAt);

  return "Observado em " + formatted + " · seu horário.";
}

// Prepara todos os valores antes de alterar qualquer elemento da tela.
function normalizeWeather(data) {
  const condition = Array.isArray(data?.weather) ? data.weather[0] : null;

  if (
    typeof data?.name !== "string" || !data.name.trim() ||
    !Number.isFinite(data?.main?.temp) ||
    !Number.isFinite(data?.main?.humidity) ||
    data.main.humidity < 0 || data.main.humidity > 100 ||
    !Number.isFinite(data?.wind?.speed) || data.wind.speed < 0 ||
    typeof condition?.description !== "string" || !condition.description.trim()
  ) {
    throw new WeatherRequestError("INVALID_WEATHER_DATA");
  }

  const name = data.name.trim();
  const country = typeof data.sys?.country === "string" && /^[A-Z]{2}$/.test(data.sys.country)
    ? data.sys.country
    : "";
  const iconCode = typeof condition.icon === "string" && /^\d{2}[dn]$/.test(condition.icon)
    ? condition.icon
    : "";

  return {
    location: country ? name + ", " + country : name,
    temperature: Math.round(data.main.temp),
    description: capitalize(condition.description.trim()),
    humidity: Math.round(data.main.humidity) + "%",
    wind: formatWindSpeed(data.wind.speed),
    iconUrl: iconCode ? "https://openweathermap.org/img/wn/" + iconCode + "@2x.png" : "",
    observedAt: formatObservationTime(data.dt),
  };
}

function errorCodeForStatus(status) {
  if (status === 400) return "CITY_INVALID";
  if (status === 404) return "CITY_NOT_FOUND";
  if (status === 429) return "RATE_LIMITED";
  if (status === 504) return "UPSTREAM_TIMEOUT";
  return "SERVICE_UNAVAILABLE";
}

async function requestWeather(city, { fetchImpl = fetch, timeoutMs = requestTimeoutMs } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(weatherEndpoint + "?city=" + encodeURIComponent(city), {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    let data;

    try {
      data = await response.json();
    } catch (error) {
      if (controller.signal.aborted) throw error;
      throw new WeatherRequestError(
        response.ok ? "INVALID_WEATHER_DATA" : errorCodeForStatus(response.status)
      );
    }

    if (!response.ok) {
      const code = Object.hasOwn(errorMessages, data?.code)
        ? data.code
        : errorCodeForStatus(response.status);
      throw new WeatherRequestError(code);
    }

    return normalizeWeather(data);
  } catch (error) {
    if (controller.signal.aborted) throw new WeatherRequestError("REQUEST_TIMEOUT");
    if (error instanceof WeatherRequestError) throw error;

    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    throw new WeatherRequestError(isOffline ? "OFFLINE" : "NETWORK_ERROR");
  } finally {
    clearTimeout(timeout);
  }
}

function setWeatherIconVisible(isVisible) {
  icon.hidden = !isVisible;

  // SVG usa o atributo hidden; a propriedade .hidden só é refletida em elementos HTML.
  if (isVisible) {
    iconFallback.setAttribute("hidden", "");
  } else {
    iconFallback.removeAttribute("hidden");
  }
}

function renderWeather(weather) {
  cityName.textContent = weather.location;
  temp.textContent = weather.temperature;
  desc.textContent = weather.description;
  humidity.textContent = weather.humidity;
  wind.textContent = weather.wind;
  setWeatherIconVisible(false);
  icon.alt = weather.description;

  if (weather.iconUrl) {
    icon.src = weather.iconUrl;

    if (icon.complete && icon.naturalWidth > 0) {
      setWeatherIconVisible(true);
    }
  } else {
    icon.removeAttribute("src");
  }

  weatherUpdated.textContent = weather.observedAt;
  weatherUpdated.hidden = !weather.observedAt;
  updateConfirmation.hidden = false;
  initialWeather.hidden = true;
  weatherBox.hidden = false;
  previousResultNotice.hidden = true;
  lastWeather = weather;
}

function showPreviousResultNotice() {
  if (!lastWeather) return;

  previousResultNotice.textContent = "Última consulta: " + lastWeather.location +
    ". Esta busca não atualizou os dados.";
  previousResultNotice.hidden = false;
  updateConfirmation.hidden = true;
}

async function getWeather(city) {
  if (isRequestInProgress) return false;

  const cityQuery = typeof city === "string" ? city.trim() : "";
  const validationCode = !cityQuery
    ? "CITY_REQUIRED"
    : cityQuery.length > maxCityLength ? "CITY_INVALID" : "";

  if (validationCode) {
    setCityError(errorMessages[validationCode]);
    setStatus(errorMessages[validationCode], "error");
    showPreviousResultNotice();
    cityInput.focus();
    return false;
  }

  const focusedBeforeRequest = document.activeElement;
  setCityError();
  previousResultNotice.hidden = true;
  loadingCity.textContent = cityQuery;
  setLoading(true);
  setStatus("Buscando informações do clima…");

  try {
    const weather = await requestWeather(cityQuery);
    renderWeather(weather);
    setStatus("Clima atualizado para " + weather.location + ".", "success");
    return true;
  } catch (error) {
    const message = error instanceof WeatherRequestError
      ? error.message
      : errorMessages.SERVICE_UNAVAILABLE;
    const isCityError = ["CITY_REQUIRED", "CITY_INVALID", "CITY_NOT_FOUND"].includes(error.code);
    if (isCityError) setCityError(message);
    setStatus(message, "error", !isCityError);
    showPreviousResultNotice();

    return false;
  } finally {
    setLoading(false);

    if (focusedBeforeRequest === searchBtn && document.activeElement === document.body) {
      searchBtn.focus();
    }
  }
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void getWeather(cityInput.value);
});

cityInput.addEventListener("input", () => {
  if (cityInput.getAttribute("aria-invalid") === "true") {
    setCityError();
    setStatus();
  }
});

icon.addEventListener("load", () => {
  setWeatherIconVisible(true);
});

icon.addEventListener("error", () => {
  setWeatherIconVisible(false);
});
