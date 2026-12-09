-- MEGA Studio Capture helper
-- MEGA Studio capture module v2.
-- Integrate this ModuleScript into the installed plugin and call Start(connectionCode)
-- automatically after the user successfully connects the plugin to the website.
-- Roblox Studio will request screenshot permission once; captures are then automatic
-- only while the website has an active build request.

local HttpService = game:GetService("HttpService")
local StudioCaptureService = game:GetService("StudioCaptureService")
local EncodingService = game:GetService("EncodingService")
local RunService = game:GetService("RunService")

local API_BASE = "https://abx-build-backend.onrender.com"
local POLL_INTERVAL = 2.5
local CAPTURE_WAIT_LIMIT = 15
-- Keep worst-case uncompressed RGBA data below the backend's 900 KB base64 cap.
local TARGET_SIZE = Vector2.new(480, 270)

local running = false
local permissionGranted = false
local activeCode = nil
local lastCaptureAt = 0
local lastDeliveredRequestId = nil

local Capture = {}

local function request(method, path, body)
	local response = HttpService:RequestAsync({
		Url = API_BASE .. path,
		Method = method,
		Headers = {
			["Content-Type"] = "application/json",
		},
		Body = body and HttpService:JSONEncode(body) or nil,
	})
	if not response.Success then
		error("MEGA capture HTTP " .. tostring(response.StatusCode))
	end
	local decoded = HttpService:JSONDecode(response.Body)
	if type(decoded) ~= "table" then
		error("MEGA capture returned invalid JSON")
	end
	return decoded
end

local function capturePngBase64()
	if not permissionGranted then
		permissionGranted = StudioCaptureService:RequestScreenshotPermissionAsync()
	end
	if not permissionGranted then
		return nil, "El usuario no concedió permiso para capturar Roblox Studio."
	end
	if not StudioCaptureService:CanCaptureScreenshot() then
		return nil, "El viewport no está disponible para captura en este momento."
	end

	local capture = StudioCaptureService:CaptureScreenshot({
		Format = Enum.StudioCaptureScreenshotFormat.PNG,
		UICaptureMode = Enum.UICaptureMode.All,
	})

	local started = os.clock()
	while capture.BufferStatus == Enum.StudioCaptureBufferStatus.NotStarted
		or capture.BufferStatus == Enum.StudioCaptureBufferStatus.Pending do
		if os.clock() - started > CAPTURE_WAIT_LIMIT then
			return nil, "La captura superó el tiempo de espera."
		end
		RunService.Heartbeat:Wait()
	end

	if capture.BufferStatus ~= Enum.StudioCaptureBufferStatus.Ready then
		local errors = capture:GetErrors()
		return nil, "Roblox Studio no pudo preparar la captura: " .. table.concat(errors, "; ")
	end

	local scaled = capture:ScaleAsync(Enum.ResamplerMode.Default, TARGET_SIZE)
	if scaled.BufferStatus ~= Enum.StudioCaptureBufferStatus.Ready then
		return nil, "No se pudo reducir el tamaño de la captura."
	end

	local pngBuffer = scaled:GetBuffer()
	local encodedBuffer = EncodingService:Base64Encode(pngBuffer)
	return buffer.tostring(encodedBuffer)
end

local function deliverCapture(connectionCode, requestId)
	local imageBase64, captureError = capturePngBase64()
	if not imageBase64 then
		warn("[MEGA CAPTURE] " .. tostring(captureError))
		return false
	end

	local result = request("POST", "/capture", {
		code = connectionCode,
		requestId = requestId,
		imageBase64 = imageBase64,
	})
	if result.ok ~= true then
		warn("[MEGA CAPTURE] Backend did not accept the image.")
		return false
	end
	lastCaptureAt = os.clock()
	return true
end

function Capture.Start(connectionCode)
	if type(connectionCode) ~= "string" or not connectionCode:match("^%d%d%d%d%d$") then
		return false, "Código MEGA inválido."
	end
	if running then
		return true, "Las capturas ya están activas."
	end

	local ok, grantedOrError = pcall(function()
		return StudioCaptureService:RequestScreenshotPermissionAsync()
	end)
	if not ok then
		return false, "No se pudo solicitar el permiso de captura: " .. tostring(grantedOrError)
	end
	if grantedOrError ~= true then
		return false, "No se concedió permiso para capturar el viewport."
	end

	permissionGranted = true
	activeCode = connectionCode
	running = true

	task.spawn(function()
		while running and activeCode == connectionCode do
			local success, payload = pcall(function()
				return request("GET", "/capture/poll/" .. connectionCode)
			end)
			if success and payload.ok == true and type(payload.capture) == "table" then
				local requestId = payload.capture.requestId
				if type(requestId) == "string" and requestId ~= "" and requestId ~= lastDeliveredRequestId then
					local captureOk, captureResult = pcall(deliverCapture, connectionCode, requestId)
					if captureOk and captureResult then
						lastDeliveredRequestId = requestId
					elseif not captureOk then
						warn("[MEGA CAPTURE] " .. tostring(captureResult))
					end
				end
			elseif not success then
				warn("[MEGA CAPTURE] Poll failed: " .. tostring(payload))
			end
			task.wait(POLL_INTERVAL)
		end
	end)

	return true, "Capturas de viewport habilitadas."
end

function Capture.Stop()
	running = false
	activeCode = nil
	return true
end

function Capture.IsRunning()
	return running
end

function Capture.GetFeatureName()
	return "STUDIO_SCREEN_CAPTURE"
end

return Capture
