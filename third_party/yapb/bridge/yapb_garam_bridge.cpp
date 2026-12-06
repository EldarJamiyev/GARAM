// SPDX-License-Identifier: Unlicense
// Clean-room C++20 <-> WASM bridge hosting YaPB inside GARAM: ZERO HOUR.

#include <yapb.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// ---------------------------------------------------------------------------
// Host imports provided by @garam/shared YapbWasmRuntime (env module)
// Coordinates passed across host boundary are in GARAM meters (+Y up).
// ---------------------------------------------------------------------------
extern "C" {
__attribute__((import_module("env"), import_name("garam_trace_line")))
void garam_trace_line (
  float sx, float sy, float sz,
  float ex, float ey, float ez,
  int32_t ignoreFlags,
  int32_t ignoreEntId,
  float *outFraction,
  float *outEndX, float *outEndY, float *outEndZ,
  float *outNormX, float *outNormY, float *outNormZ,
  int32_t *outHitEntId,
  int32_t *outStartSolid,
  int32_t *outAllSolid);

__attribute__((import_module("env"), import_name("garam_trace_hull")))
void garam_trace_hull (
  float sx, float sy, float sz,
  float ex, float ey, float ez,
  int32_t ignoreFlags,
  int32_t hullNum,
  int32_t ignoreEntId,
  float *outFraction,
  float *outEndX, float *outEndY, float *outEndZ,
  float *outNormX, float *outNormY, float *outNormZ,
  int32_t *outHitEntId,
  int32_t *outStartSolid,
  int32_t *outAllSolid);

__attribute__((import_module("env"), import_name("garam_has_los")))
int32_t garam_has_los (float ax, float ay, float az, float bx, float by, float bz);
}

// ---------------------------------------------------------------------------
// Global GoldSrc / Metamod ABI state (required by YaPB core modules)
// ---------------------------------------------------------------------------
gamefuncs_t dllapi {};
newgamefuncs_t newapi {};
enginefuncs_t engfuncs {};
gamedll_funcs_t dllfuncs {};

static meta_globals_t g_meta_globals {};
static mutil_funcs_t g_meta_util {};
static globalvars_t g_globals {};

meta_globals_t *gpMetaGlobals = &g_meta_globals;
gamedll_funcs_t *gpGamedllFuncs = &dllfuncs;
mutil_funcs_t *gpMetaUtilFuncs = &g_meta_util;
globalvars_t *globals = &g_globals;

constinit plugin_info_t Plugin_info = {
  .ifvers = META_INTERFACE_VERSION,
  .name = bot::product.name.chars (),
  .version = bot::product.version.chars (),
  .date = bot::product.date.chars (),
  .author = bot::product.author.chars (),
  .url = bot::product.url.chars (),
  .logtag = bot::product.logtag.chars (),
  .loadable = PT_CHANGELEVEL,
  .unloadable = PT_ANYTIME,
};

// ---------------------------------------------------------------------------
// Clean-room stubs for non-WASI POSIX symbols & excluded HLDS-only modules
// ---------------------------------------------------------------------------
extern "C" {
void *dlopen (const char *, int) { return nullptr; }
void *dlsym (void *, const char *) { return nullptr; }
int dlclose (void *) { return 0; }
int dladdr (const void *, struct Dl_info *) { return 0; }

int socket (int, int, int) { return -1; }
int connect (int, const struct sockaddr *, socklen_t) { return -1; }
int setsockopt (int, int, int, const void *, socklen_t) { return -1; }
ssize_t sendmsg (int, const struct msghdr *, int) { return -1; }
ssize_t sendto (int, const void *, size_t, int, const struct sockaddr *, socklen_t) { return -1; }
int getaddrinfo (const char *, const char *, const struct addrinfo *, struct addrinfo **) { return -1; }
void freeaddrinfo (struct addrinfo *) {}
const char *gai_strerror (int) { return "unsupported"; }
int mkstemp (char *tmpl) {
  if (tmpl) {
    size_t len = strlen (tmpl);
    if (len >= 6) {
      memcpy (tmpl + len - 6, "000000", 6);
    }
  }
  return -1;
}
}

namespace bot {

bool Rehlds::Ensure () { return false; }
bool Rehlds::Probe () { return false; }
bool Rehlds::DropClient (int, ystl::StringRef) { return false; }

void PingBitMsg::Clear () {}
void PingBitMsg::Write (int32_t, int32_t) {}
void PingBitMsg::Finish () {}
void PingBitMsg::Send (edict_t *) {}
void PingBitMsg::Broadcast () {}
void PingBitMsg::WritePayload () {}
void FakePingManager::BuildPayload () {}
bool FakePingManager::HasFeature () const { return false; }
void FakePingManager::Reset (edict_t *) {}
void FakePingManager::Recalculate () {}
void FakePingManager::Calculate () {}
void FakePingManager::Emit (edict_t *) {}
void FakePingManager::OnClientPutInServer (edict_t *) {}
void FakePingManager::Broadcast () {}
void FakePingManager::RestartTimer () {}
int FakePingManager::RandomBase () const { return 18; }

FunMode::FunMode () = default;
void FunMode::ApplyTron () {}
void FunMode::ApplyNewYear () {}
void FunMode::ApplyHaunted () {}
void FunMode::ApplyDark () {}
void FunMode::ApplyStoned () {}
void FunMode::ApplyMars () {}
void FunMode::TurnOff () {}
void FunMode::OnModeChanged () {}
FunModeId FunMode::ParseMode (ystl::StringRef) { return FunModeId::Off; }
ystl::StringRef FunMode::KeywordOf (FunModeId) { return ""; }
ystl::StringRef FunMode::MessageOf (FunModeId) { return ""; }
void FunMode::Update () {}
void FunMode::SetMode (FunModeId) {}

void ServerQueryHook::Init () {}
int32_t YSTL_STDCALL ServerQueryHook::SendTo (int, const void *, size_t, int, const struct sockaddr *, int) { return -1; }
void EntityLinkHook::Initialize () {}
bool EntityLinkHook::NeedsBypass () const { return false; }
ystl::SharedLibrary::Func EntityLinkHook::LookupSymbol (ystl::SharedLibrary::Handle, const char *) { return nullptr; }
bool EntityLinkHook::CallPlayerFunction (edict_t *) { return false; }

} // namespace bot

// ---------------------------------------------------------------------------
// Coordinate & unit conversion: GARAM meters (+Y up) <-> GoldSrc units (+Z up)
// 1.0 meter = 39.3701 Hammer units (player hull: 16u = 0.406m, 72u = 1.829m)
// ---------------------------------------------------------------------------
namespace {

constexpr float kMetersToUnits = 39.3701f;
constexpr float kUnitsToMeters = 1.0f / kMetersToUnits;
constexpr float kPi = 3.14159265358979323846f;
constexpr float kDegToRad = kPi / 180.0f;
constexpr float kRadToDeg = 180.0f / kPi;

inline ystl::Vector toGoldSrc (float gx, float gy, float gz) {
  return { gx * kMetersToUnits, -gz * kMetersToUnits, gy * kMetersToUnits };
}

inline void toGaram (const ystl::Vector &v, float &gx, float &gy, float &gz) {
  gx = v.x * kUnitsToMeters;
  gy = v.z * kUnitsToMeters;
  gz = -v.y * kUnitsToMeters;
}

inline float garamYawToGoldSrcDeg (float yawRad) {
  float deg = 90.0f + yawRad * kRadToDeg;
  while (deg > 180.0f) deg -= 360.0f;
  while (deg <= -180.0f) deg += 360.0f;
  return deg;
}

inline float goldSrcYawDegToGaramRad (float yawDeg) {
  float rad = (yawDeg - 90.0f) * kDegToRad;
  while (rad > kPi) rad -= 2.0f * kPi;
  while (rad <= -kPi) rad += 2.0f * kPi;
  return rad;
}

inline float garamPitchToGoldSrcDeg (float pitchRad) {
  return -pitchRad * kRadToDeg;
}

inline float goldSrcPitchDegToGaramRad (float pitchDeg) {
  return -pitchDeg * kDegToRad;
}

// ---------------------------------------------------------------------------
// Clean-room entity pool, CVar store, and string interning
// ---------------------------------------------------------------------------
constexpr int kMaxBridgeEdicts = 256;
constexpr int kSmokeEdictStart = 33;
constexpr int kMaxSmokeSpheres = 32;
constexpr int kMaxBridgeCvars = 256;
constexpr int kMaxBridgeStrings = 512;

edict_t g_edicts[kMaxBridgeEdicts] {};
char g_map_name[64] = "de_dust2";
char g_info_buffers[33][256] {};

struct SmokeSphere {
  bool active {};
  float gx {}, gy {}, gz {}, gRadius {};
  ystl::Vector gsCenter {};
  float gsRadius {};
};
SmokeSphere g_smokes[kMaxSmokeSpheres] {};

cvar_t *g_cvars[kMaxBridgeCvars] {};
int g_num_cvars = 0;

struct CVarStore {
  char name[64] {};
  char val[128] {};
  cvar_t cvar {};
};
CVarStore g_builtin_cvars[16] {};
int g_num_builtin_cvars = 0;

char g_strings[kMaxBridgeStrings][128] {};
int g_num_strings = 0;

struct BotCommandSlot {
  vec3_t viewangles {};
  float forwardmove {};
  float sidemove {};
  float upmove {};
  uint16_t buttons {};
  uint8_t impulse {};
  uint8_t msec {};
  bool updated {};
};
BotCommandSlot g_bot_cmds[33] {};

uint32_t g_rng_state = 0x13579BDFu;
inline uint32_t nextRand () {
  g_rng_state ^= g_rng_state << 13;
  g_rng_state ^= g_rng_state >> 17;
  g_rng_state ^= g_rng_state << 5;
  return g_rng_state;
}

cvar_t *findCvar (const char *name) {
  if (!name) return nullptr;
  for (int i = 0; i < g_num_cvars; ++i) {
    if (g_cvars[i] && g_cvars[i]->name && strcmp (g_cvars[i]->name, name) == 0) {
      return g_cvars[i];
    }
  }
  return nullptr;
}

cvar_t *registerBuiltinCvar (const char *name, const char *val) {
  if (auto *existing = findCvar (name)) return existing;
  if (g_num_builtin_cvars >= 16 || g_num_cvars >= kMaxBridgeCvars) return nullptr;
  auto &slot = g_builtin_cvars[g_num_builtin_cvars++];
  snprintf (slot.name, sizeof (slot.name), "%s", name);
  snprintf (slot.val, sizeof (slot.val), "%s", val);
  slot.cvar.name = slot.name;
  slot.cvar.string = slot.val;
  slot.cvar.value = static_cast<float> (atof (slot.val));
  g_cvars[g_num_cvars++] = &slot.cvar;
  return &slot.cvar;
}

bool segmentIntersectsSmoke (const ystl::Vector &a, const ystl::Vector &b) {
  const float dx = b.x - a.x;
  const float dy = b.y - a.y;
  const float dz = b.z - a.z;
  const float lenSq = dx * dx + dy * dy + dz * dz;
  if (lenSq <= 1e-6f) return false;

  for (int i = 0; i < kMaxSmokeSpheres; ++i) {
    const auto &s = g_smokes[i];
    if (!s.active) continue;
    const float fx = a.x - s.gsCenter.x;
    const float fy = a.y - s.gsCenter.y;
    const float fz = a.z - s.gsCenter.z;
    float t = -(fx * dx + fy * dy + fz * dz) / lenSq;
    if (t < 0.0f) t = 0.0f;
    else if (t > 1.0f) t = 1.0f;
    const float cx = a.x + dx * t - s.gsCenter.x;
    const float cy = a.y + dy * t - s.gsCenter.y;
    const float cz = a.z + dz * t - s.gsCenter.z;
    if (cx * cx + cy * cy + cz * cz <= s.gsRadius * s.gsRadius) {
      return true;
    }
  }
  return false;
}

int indexOfEdict (const edict_t *e) {
  if (!e) return 0;
  ptrdiff_t idx = e - g_edicts;
  if (idx < 0 || idx >= kMaxBridgeEdicts) return 0;
  return static_cast<int> (idx);
}

static void noopClientCommand (edict_t *, const char *, ...) {}
static void noopAlertMessage (ALERT_TYPE, const char *, ...) {}

static int32_t g_requested_fake_slot = 0;

void initEngineTables () {
  memset (&engfuncs, 0, sizeof (engfuncs));
  memset (&dllapi, 0, sizeof (dllapi));
  memset (&newapi, 0, sizeof (newapi));
  memset (&dllfuncs, 0, sizeof (dllfuncs));
  dllfuncs.dllapi_table = &dllapi;
  dllfuncs.newapi_table = &newapi;

  for (int i = 0; i < kMaxBridgeEdicts; ++i) {
    g_edicts[i] = edict_t {};
    g_edicts[i].free = (i == 0) ? 0 : 1;
    g_edicts[i].v.pContainingEntity = &g_edicts[i];
  }
  g_edicts[0].v.classname = "worldspawn";
  g_edicts[0].v.solid = SOLID_BSP;

  engfuncs.pfnAllocString = [] (const char *s) -> int {
    if (!s || !s[0]) return 0;
    for (int i = 0; i < g_num_strings; ++i) {
      if (strcmp (g_strings[i], s) == 0) {
        return static_cast<int> (reinterpret_cast<uintptr_t> (g_strings[i]));
      }
    }
    if (g_num_strings >= kMaxBridgeStrings) return 0;
    snprintf (g_strings[g_num_strings], 128, "%s", s);
    return static_cast<int> (reinterpret_cast<uintptr_t> (g_strings[g_num_strings++]));
  };
  engfuncs.pfnSzFromIndex = [] (int i) -> const char * {
    return string_t::from (i);
  };
  engfuncs.pfnPrecacheModel = [] (const char *) -> int { return 1; };
  engfuncs.pfnPrecacheSound = [] (const char *) -> int { return 1; };
  engfuncs.pfnSetModel = [] (edict_t *e, const char *m) {
    if (e && m) e->v.model = m;
  };
  engfuncs.pfnSetOrigin = [] (edict_t *e, const float *org) {
    if (e && org) {
      e->v.origin = ystl::Vector (org[0], org[1], org[2]);
    }
  };
  engfuncs.pfnIndexOfEdict = [] (const edict_t *e) -> int { return indexOfEdict (e); };
  engfuncs.pfnPEntityOfEntIndex = [] (int idx) -> edict_t * {
    if (idx < 0 || idx >= kMaxBridgeEdicts) return nullptr;
    return &g_edicts[idx];
  };
  engfuncs.pfnEntOffsetOfPEntity = [] (const edict_t *e) -> int { return indexOfEdict (e); };
  engfuncs.pfnPEntityOfEntOffset = [] (int idx) -> edict_t * {
    if (idx < 0 || idx >= kMaxBridgeEdicts) return nullptr;
    return &g_edicts[idx];
  };
  engfuncs.pfnCreateEntity = [] () -> edict_t * {
    for (int i = kSmokeEdictStart + kMaxSmokeSpheres; i < kMaxBridgeEdicts; ++i) {
      if (g_edicts[i].free) {
        g_edicts[i] = edict_t {};
        g_edicts[i].free = 0;
        g_edicts[i].v.pContainingEntity = &g_edicts[i];
        return &g_edicts[i];
      }
    }
    return nullptr;
  };
  engfuncs.pfnCreateNamedEntity = [] (string_t cls) -> edict_t * {
    edict_t *e = engfuncs.pfnCreateEntity ();
    if (e) e->v.classname = cls;
    return e;
  };
  engfuncs.pfnRemoveEntity = [] (edict_t *e) {
    int idx = indexOfEdict (e);
    if (idx > 0) g_edicts[idx].free = 1;
  };
  engfuncs.pfnCreateFakeClient = [] (const char *netname) -> edict_t * {
    auto initSlot = [&] (int i) -> edict_t * {
      g_edicts[i] = edict_t {};
      g_edicts[i].free = 0;
      g_edicts[i].v.pContainingEntity = &g_edicts[i];
      g_edicts[i].v.flags = FL_CLIENT | FL_FAKECLIENT | FL_ONGROUND;
      g_edicts[i].v.netname = engfuncs.pfnAllocString (netname ? netname : "YaPB");
      g_edicts[i].v.classname = "player";
      g_edicts[i].v.maxspeed = 250.0f;
      g_edicts[i].v.fov = 90.0f;
      g_edicts[i].v.view_ofs = ystl::Vector (0.0f, 0.0f, 28.0f);
      return &g_edicts[i];
    };
    if (g_requested_fake_slot >= 1 && g_requested_fake_slot <= globals->maxClients && g_requested_fake_slot < kSmokeEdictStart) {
      return initSlot (g_requested_fake_slot);
    }
    for (int i = 1; i <= globals->maxClients && i < kSmokeEdictStart; ++i) {
      if (g_edicts[i].free) {
        return initSlot (i);
      }
    }
    return nullptr;
  };
  engfuncs.pfnFindEntityByString = [] (edict_t *startAfter, const char *field, const char *val) -> edict_t * {
    if (!field || !val) return nullptr;
    int startIdx = startAfter ? indexOfEdict (startAfter) + 1 : 1;
    const bool byClass = strcmp (field, "classname") == 0;
    for (int i = startIdx; i < kMaxBridgeEdicts; ++i) {
      if (g_edicts[i].free) continue;
      if (byClass && strcmp (g_edicts[i].v.classname.chars (), val) == 0) {
        return &g_edicts[i];
      }
    }
    return nullptr;
  };
  engfuncs.pfnFindEntityInSphere = [] (edict_t *startAfter, const float *org, float rad) -> edict_t * {
    if (!org) return nullptr;
    int startIdx = startAfter ? indexOfEdict (startAfter) + 1 : 1;
    const float radSq = rad * rad;
    const ystl::Vector center (org[0], org[1], org[2]);
    for (int i = startIdx; i < kMaxBridgeEdicts; ++i) {
      if (g_edicts[i].free) continue;
      if (g_edicts[i].v.origin.distance_sq (center) <= radSq) {
        return &g_edicts[i];
      }
    }
    return nullptr;
  };
  engfuncs.pfnTraceLine = [] (const float *v1, const float *v2, int ignoreMonsters, edict_t *skip, TraceResult *ptr) {
    if (!ptr || !v1 || !v2) return;
    *ptr = TraceResult {};
    float sx, sy, sz, ex, ey, ez;
    toGaram (ystl::Vector (v1[0], v1[1], v1[2]), sx, sy, sz);
    toGaram (ystl::Vector (v2[0], v2[1], v2[2]), ex, ey, ez);

    float frac = 1.0f, endX = ex, endY = ey, endZ = ez, normX = 0.0f, normY = 1.0f, normZ = 0.0f;
    int32_t hitId = 0, startSolid = 0, allSolid = 0;
    garam_trace_line (
      sx, sy, sz, ex, ey, ez,
      ignoreMonsters, indexOfEdict (skip),
      &frac, &endX, &endY, &endZ, &normX, &normY, &normZ,
      &hitId, &startSolid, &allSolid);

    ptr->flFraction = frac;
    ptr->vecEndPos = toGoldSrc (endX, endY, endZ);
    ptr->vecPlaneNormal = ystl::Vector (normX, -normZ, normY);
    ptr->pHit = (frac < 1.0f && hitId >= 0 && hitId < kMaxBridgeEdicts) ? &g_edicts[hitId] : nullptr;
    ptr->fStartSolid = startSolid;
    ptr->fAllSolid = allSolid;
    ptr->fInOpen = !startSolid && !allSolid ? 1 : 0;
  };
  engfuncs.pfnTraceHull = [] (const float *v1, const float *v2, int ignoreMonsters, int hullNum, edict_t *skip, TraceResult *ptr) {
    if (!ptr || !v1 || !v2) return;
    *ptr = TraceResult {};
    float sx, sy, sz, ex, ey, ez;
    toGaram (ystl::Vector (v1[0], v1[1], v1[2]), sx, sy, sz);
    toGaram (ystl::Vector (v2[0], v2[1], v2[2]), ex, ey, ez);

    float frac = 1.0f, endX = ex, endY = ey, endZ = ez, normX = 0.0f, normY = 1.0f, normZ = 0.0f;
    int32_t hitId = 0, startSolid = 0, allSolid = 0;
    garam_trace_hull (
      sx, sy, sz, ex, ey, ez,
      ignoreMonsters, hullNum, indexOfEdict (skip),
      &frac, &endX, &endY, &endZ, &normX, &normY, &normZ,
      &hitId, &startSolid, &allSolid);

    ptr->flFraction = frac;
    ptr->vecEndPos = toGoldSrc (endX, endY, endZ);
    ptr->vecPlaneNormal = ystl::Vector (normX, -normZ, normY);
    ptr->pHit = (frac < 1.0f && hitId >= 0 && hitId < kMaxBridgeEdicts) ? &g_edicts[hitId] : nullptr;
    ptr->fStartSolid = startSolid;
    ptr->fAllSolid = allSolid;
    ptr->fInOpen = !startSolid && !allSolid ? 1 : 0;
  };
  engfuncs.pfnTraceModel = [] (const float *v1, const float *v2, int hullNum, edict_t *ent, TraceResult *ptr) {
    engfuncs.pfnTraceHull (v1, v2, 0, hullNum, nullptr, ptr);
    if (ptr && ptr->flFraction < 1.0f && ent) ptr->pHit = ent;
  };
  engfuncs.pfnPointContents = [] (const float *) -> int { return CONTENTS_EMPTY; };
  engfuncs.pfnCheckVisibility = [] (const edict_t *, unsigned char *) -> int { return 1; };
  engfuncs.pfnSetFatPVS = [] (const float *) -> unsigned char * {
    static unsigned char pvs[64] { 0xFF };
    return pvs;
  };
  engfuncs.pfnSetFatPAS = engfuncs.pfnSetFatPVS;
  engfuncs.pfnCVarRegister = [] (cvar_t *c) {
    if (!c || !c->name) return;
    if (!findCvar (c->name) && g_num_cvars < kMaxBridgeCvars) {
      c->value = c->string ? static_cast<float> (atof (c->string)) : 0.0f;
      g_cvars[g_num_cvars++] = c;
    }
  };
  engfuncs.pfnCVarGetPointer = [] (const char *name) -> cvar_t * { return findCvar (name); };
  engfuncs.pfnCVarGetString = [] (const char *name) -> const char * {
    auto *c = findCvar (name);
    return (c && c->string) ? c->string : "";
  };
  engfuncs.pfnCVarGetFloat = [] (const char *name) -> float {
    auto *c = findCvar (name);
    return c ? c->value : 0.0f;
  };
  engfuncs.pfnCVarSetFloat = [] (const char *name, float val) {
    if (auto *c = findCvar (name)) c->value = val;
  };
  engfuncs.pfnCvar_DirectSet = [] (cvar_t *c, const char *val) {
    if (!c) return;
    c->string = val;
    c->value = val ? static_cast<float> (atof (val)) : 0.0f;
  };
  engfuncs.pfnCVarSetString = [] (const char *name, const char *val) {
    if (auto *c = findCvar (name)) engfuncs.pfnCvar_DirectSet (c, val);
  };
  engfuncs.pfnGetInfoKeyBuffer = [] (edict_t *e) -> char * {
    int idx = indexOfEdict (e);
    if (idx < 0 || idx > 32) idx = 0;
    return g_info_buffers[idx];
  };
  engfuncs.pfnInfoKeyValue = [] (char *, const char *) -> const char * { return ""; };
  engfuncs.pfnSetClientKeyValue = [] (int, char *, const char *, const char *) {};
  engfuncs.pfnGetGameDir = [] (char *out) {
    if (out) strcpy (out, "cstrike");
  };
  engfuncs.pfnIsDedicatedServer = [] () -> int { return 1; };
  engfuncs.pfnTime = [] () -> float { return globals->time; };
  engfuncs.pfnRandomLong = [] (int32_t lo, int32_t hi) -> int32_t {
    if (hi <= lo) return lo;
    uint32_t span = static_cast<uint32_t> (hi - lo + 1);
    return lo + static_cast<int32_t> (nextRand () % span);
  };
  engfuncs.pfnRandomFloat = [] (float lo, float hi) -> float {
    float t = static_cast<float> (nextRand () & 0xFFFFFF) / static_cast<float> (0x1000000);
    return lo + (hi - lo) * t;
  };
  engfuncs.pfnRunPlayerMove = [] (edict_t *fakeclient, const float *viewangles, float forwardmove, float sidemove, float upmove, unsigned short buttons, byte impulse, byte msec) {
    int idx = indexOfEdict (fakeclient);
    if (idx < 1 || idx > 32) return;
    auto &cmd = g_bot_cmds[idx];
    if (viewangles) {
      cmd.viewangles = ystl::Vector (viewangles[0], viewangles[1], viewangles[2]);
    }
    cmd.forwardmove = forwardmove;
    cmd.sidemove = sidemove;
    cmd.upmove = upmove;
    cmd.buttons = buttons;
    cmd.impulse = impulse;
    cmd.msec = msec;
    cmd.updated = true;
  };
  engfuncs.pfnSetClientMaxspeed = [] (const edict_t *e, float spd) {
    int idx = indexOfEdict (e);
    if (idx >= 1 && idx <= 32) g_edicts[idx].v.maxspeed = spd;
  };
  engfuncs.pfnGetPlayerAuthId = [] (edict_t *) -> const char * { return "BOT"; };
  engfuncs.pfnGetPlayerStats = [] (const edict_t *, int *ping, int *loss) {
    if (ping) *ping = 12;
    if (loss) *loss = 0;
  };
  engfuncs.pfnGetModelPtr = [] (edict_t *) -> void * { return nullptr; };
  engfuncs.pfnGetBonePosition = [] (const edict_t *, int, float *, float *) {};
  engfuncs.pfnServerCommand = [] (const char *) {};
  engfuncs.pfnClientCommand = noopClientCommand;
  engfuncs.pfnClientPrintf = [] (edict_t *, int, const char *) {};
  engfuncs.pfnServerPrint = [] (const char *) {};
  engfuncs.pfnAlertMessage = noopAlertMessage;
  engfuncs.pfnMessageBegin = [] (int, int, const float *, edict_t *) {};
  engfuncs.pfnMessageEnd = [] () {};
  engfuncs.pfnWriteByte = [] (int) {};
  engfuncs.pfnWriteChar = [] (int) {};
  engfuncs.pfnWriteShort = [] (int) {};
  engfuncs.pfnWriteLong = [] (int) {};
  engfuncs.pfnWriteAngle = [] (float) {};
  engfuncs.pfnWriteCoord = [] (float) {};
  engfuncs.pfnWriteString = [] (const char *) {};
  engfuncs.pfnWriteEntity = [] (int) {};
  engfuncs.pfnRegUserMsg = [] (const char *, int) -> int { return 64; };
  engfuncs.pfnAddServerCommand = [] (const char *, void (*)()) {};
  engfuncs.pfnLoadFileForMe = [] (const char *, int *len) -> byte * {
    if (len) *len = 0;
    return nullptr;
  };
  engfuncs.pfnFreeFile = [] (void *) {};
  engfuncs.pfngetfilesize = [] (const char *) -> int { return 0; };
  engfuncs.pfnEmitSound = [] (edict_t *, int, const char *, float, float, int, int) {};
  engfuncs.pfnLightStyle = [] (int, const char *) {};
  engfuncs.pfnDecalIndex = [] (const char *) -> int { return 1; };
  engfuncs.pfnChangeLevel = [] (const char *, const char *) {};
  engfuncs.pfnFreeEntPrivateData = [] (edict_t *) {};
  engfuncs.pfnCmd_Args = [] () -> const char * { return ""; };
  engfuncs.pfnCmd_Argv = [] (int) -> const char * { return ""; };
  engfuncs.pfnCmd_Argc = [] () -> int { return 0; };

  dllapi.pfnClientConnect = [] (edict_t *, const char *, const char *, char[128]) -> qboolean { return HLTrue; };
  dllapi.pfnClientPutInServer = [] (edict_t *) {};
  dllapi.pfnClientCommand = [] (edict_t *) {};
  dllapi.pfnClientDisconnect = [] (edict_t *) {};
  dllapi.pfnClientKill = [] (edict_t *) {};
  dllapi.pfnSpawn = [] (edict_t *) -> int { return 0; };
  dllapi.pfnKeyValue = [] (edict_t *, KeyValueData *) {};
  dllapi.pfnUse = [] (edict_t *, edict_t *) {};
  g_meta_util.pfnCallGameEntity = [] (plugin_info_t *, const char *, entvars_t *) -> int { return 1; };
  g_meta_util.pfnGetUserMsgID = [] (plugin_info_t *, const char *, int *) -> int { return 64; };

  registerBuiltinCvar ("sv_maxspeed", "250");
  registerBuiltinCvar ("sv_gravity", "800");
  registerBuiltinCvar ("mp_friendlyfire", "0");
  registerBuiltinCvar ("mp_freezetime", "0");
  registerBuiltinCvar ("mp_roundtime", "2");
  registerBuiltinCvar ("mp_c4timer", "40");
  registerBuiltinCvar ("mp_limitteams", "0");
  registerBuiltinCvar ("mp_autoteambalance", "0");
  registerBuiltinCvar ("mp_flashlight", "0");
  registerBuiltinCvar ("mp_footsteps", "1");
}

} // namespace

// ---------------------------------------------------------------------------
// Friend hook into bot::Bot, bot::Graph, and bot::GameState
// ---------------------------------------------------------------------------
namespace bot {

struct GraphHook {
  static void finalizeGraph () {
    graph.InitBuckets ();
    graph.hash_table_.reserve (graph.paths_.size ());
    for (const auto &p : graph.paths_) {
      graph.AddToBucket (p.origin, p.number);
    }
    graph.PopulateNodes ();
    planner.Init ();
    graph.has_changed_ = false;
  }

  static void resetGraph () {
    graph.Reset ();
  }

  static void addNavNode (int32_t id, float gx, float gy, float gz, int32_t flags, float radiusMeters) {
    const int needed = id + 1;
    while (graph.Length () < needed) {
      Path p {};
      p.number = graph.Length ();
      p.radius = 48.0f;
      graph.paths_.push (p);
    }
    auto &node = graph.paths_[id];
    node.number = id;
    node.origin = toGoldSrc (gx, gy, gz);
    node.flags = flags;
    node.radius = ystl::max (24.0f, radiusMeters * kMetersToUnits);
  }

  static void connectNav (int32_t fromId, int32_t toId, int32_t flags, float distanceMeters) {
    if (!graph.Exists (fromId) || !graph.Exists (toId) || fromId == toId) return;
    auto &node = graph.paths_[fromId];
    for (int i = 0; i < kMaxNodeLinks; ++i) {
      if (node.links[i].index == toId) return;
      if (node.links[i].index == kInvalidNodeIndex) {
        node.links[i].index = static_cast<int16_t> (toId);
        node.links[i].flags = static_cast<uint16_t> (flags);
        const float distUnits = distanceMeters > 0.0f
          ? distanceMeters * kMetersToUnits
          : node.origin.distance (graph.paths_[toId].origin);
        node.links[i].distance = static_cast<int32_t> (ystl::max (1.0f, distUnits));
        return;
      }
    }
  }
};

struct ManagerHook {
  static void finalizeGraph () {
    GraphHook::finalizeGraph ();
    for (auto &bot : bots) {
      bot.planner_ = ystl::make_unique<AStarAlgo> (graph.Length ());
      bot.path_walk_.Init (static_cast<size_t> (graph.Length ()));
      bot.build_path_.Init (static_cast<size_t> (graph.Length ()));
    }
  }

  static void resetGraph () {
    GraphHook::resetGraph ();
  }

  static void addNavNode (int32_t id, float gx, float gy, float gz, int32_t flags, float radiusMeters) {
    GraphHook::addNavNode (id, gx, gy, gz, flags, radiusMeters);
  }

  static void connectNav (int32_t fromId, int32_t toId, int32_t flags, float distanceMeters) {
    GraphHook::connectNav (fromId, toId, flags, distanceMeters);
  }

  static Bot *ensureBotAtSlot (int32_t slot, Team team, Difficulty difficulty) {
    if (slot < 1 || slot > globals->maxClients || slot >= kSmokeEdictStart) return nullptr;
    if (auto *existing = bots.FindBotByIndex (slot - 1)) {
      existing->team_ = team;
      existing->wanted_team_ = util.ConvertFromCsTeam (team);
      existing->difficulty_ = difficulty;
      return existing;
    }

    if (graph.Length () == 0) {
      GraphHook::addNavNode (0, 0.0f, 0.0f, 0.0f, 0, 1.5f);
      GraphHook::finalizeGraph ();
    }

    char nameBuf[32] {};
    snprintf (nameBuf, sizeof (nameBuf), "YaPB_%d", slot);
    g_requested_fake_slot = slot;
    g_edicts[slot].free = 1;
    bots.Create (nameBuf, difficulty, Personality::Normal, Team::Invalid, Skin::Random, true);
    g_requested_fake_slot = 0;

    Bot *raw = bots.FindBotByIndex (slot - 1);
    if (!raw) return nullptr;

    raw->not_started_ = false;
    raw->buying_finished_ = true;
    raw->is_alive_ = true;
    raw->team_ = team;
    raw->wanted_team_ = util.ConvertFromCsTeam (team);
    raw->current_weapon_ = Weapon::AK47;
    raw->pev->weapons |= ystl::bit (Weapon::AK47) | ystl::bit (Weapon::Knife);
    raw->ammo_in_clip_[ystl::to_underlying (Weapon::AK47)] = 30;
    raw->ammo_[ystl::to_underlying (Weapon::AK47)] = 90;

    tickmgr.OnBotRound (raw);
    return raw;
  }

  static void syncPlayerState (
    int32_t slot, int32_t alive, int32_t teamInt,
    float gx, float gy, float gz,
    float gvx, float gvy, float gvz,
    float garamYawRad, float garamPitchRad,
    float health, float armor,
    int32_t activeWeaponId, int32_t clip, int32_t reserve, int32_t cash,
    int32_t isBot, int32_t difficultyInt
  ) {
    if (slot < 1 || slot > globals->maxClients || slot >= kSmokeEdictStart) return;
    Team team = Team::Terrorist;
    if (teamInt == 1) team = Team::CT;
    else if (teamInt == 2) team = Team::Spectator;

    Bot *botPtr = nullptr;
    if (isBot) {
      auto diff = static_cast<Difficulty> (ystl::clamp (difficultyInt, 0, 4));
      botPtr = ensureBotAtSlot (slot, team, diff);
    }

    edict_t *ent = &g_edicts[slot];
    ent->free = 0;
    ent->v.pContainingEntity = ent;
    ent->v.classname = "player";
    char playerNetName[32] {};
    snprintf (playerNetName, sizeof (playerNetName), "%s_%d", isBot ? "YaPB" : "Player", slot);
    ent->v.netname = engfuncs.pfnAllocString (playerNetName);
    // GoldSrc pev->origin is the center of the 72-unit standing hull (+0.9144m above feet)
    ent->v.origin = toGoldSrc (gx, gy + 0.9144f, gz);
    ent->v.velocity = toGoldSrc (gvx, gvy, gvz);
    ent->v.v_angle = ystl::Vector (garamPitchToGoldSrcDeg (garamPitchRad), garamYawToGoldSrcDeg (garamYawRad), 0.0f);
    ent->v.angles = ystl::Vector (-ent->v.v_angle.x * (1.0f / 3.0f), ent->v.v_angle.y, 0.0f);
    ent->v.health = health;
    ent->v.armorvalue = armor;
    ent->v.deadflag = alive ? DEAD_NO : DEAD_DEAD;
    ent->v.movetype = alive ? MOVETYPE_WALK : MOVETYPE_NONE;
    ent->v.solid = alive ? SOLID_SLIDEBOX : SOLID_NOT;
    ent->v.maxspeed = alive ? 250.0f : 0.0f;
    ent->v.fov = 90.0f;
    ent->v.view_ofs = ystl::Vector (0.0f, 0.0f, 28.0f);
    ent->v.absmin = ent->v.origin + VEC_HULL_MIN;
    ent->v.absmax = ent->v.origin + VEC_HULL_MAX;
    ent->v.flags = FL_CLIENT | FL_ONGROUND | (isBot ? FL_FAKECLIENT : 0);

    auto &cl = clients[slot - 1];
    cl.ent = ent;
    cl.origin = ent->v.origin;
    cl.team = team;
    cl.team2 = team;
    cl.flags = ClientFlags::Used;
    if (alive) cl.flags |= ClientFlags::Alive;
    if (isBot) cl.flags |= ClientFlags::Bot;

    if (botPtr) {
      botPtr->not_started_ = false;
      botPtr->buying_finished_ = true;
      botPtr->is_alive_ = (alive != 0);
      botPtr->team_ = team;
      botPtr->money_amount_ = cash;
      if (activeWeaponId > 0 && activeWeaponId < kMaxWeapons) {
        botPtr->current_weapon_ = static_cast<Weapon> (activeWeaponId);
        botPtr->pev->weapons |= ystl::bit (botPtr->current_weapon_) | ystl::bit (Weapon::Knife);
        botPtr->ammo_in_clip_[activeWeaponId] = clip;
        botPtr->ammo_[activeWeaponId] = reserve;
      }
      botPtr->UpdateBodyAngles ();
    }
  }

  static void stepBot (int32_t slot, float dt, float gameTime) {
    globals->time = gameTime;
    globals->frametime = dt > 0.0f ? dt : (1.0f / 64.0f);

    if (slot < 1 || slot > globals->maxClients) return;
    Bot *b = bots.FindBotByIndex (slot - 1);
    if (!b || !b->is_alive_) return;

    // Preserve YaPB's natural staggered think/heavy intervals across bots to prevent
    // 10-bot simultaneous A* spikes; keep command output fresh at 64Hz.
    b->command_timer_.invalidate ();
    b->not_started_ = false;
    b->buying_finished_ = true;

    game_state.UpdateActiveGrenade ();
    tickmgr.Frame (b);

    // Enforce live smoke occlusion + raycast LOS check on selected enemy
    if (!game.IsNullEntity (b->enemy_.current)) {
      float ax, ay, az, bx, by, bz;
      toGaram (b->GetEyesPos (), ax, ay, az);
      toGaram (b->enemy_.current->v.origin + b->enemy_.current->v.view_ofs, bx, by, bz);

      const bool smokeBlocked = segmentIntersectsSmoke (b->GetEyesPos (), b->enemy_.current->v.origin + b->enemy_.current->v.view_ofs);
      const bool hostClear = (garam_has_los (ax, ay, az, bx, by, bz) != 0);
      if (smokeBlocked || !hostClear) {
        b->enemy_.current = nullptr;
        b->states_ &= ~Sense::SeeingEnemy;
        b->wants_to_fire_ = false;
        b->buttons_.ReleaseAttack ();
        g_bot_cmds[slot].buttons &= ~static_cast<uint16_t> (IN_ATTACK);
      }
    }
  }

  static void readBotCommand (
    int32_t slot,
    float *outForward, float *outStrafe,
    float *outWishX, float *outWishZ,
    float *outAimYawRad, float *outAimPitchRad,
    int32_t *outButtons,
    int32_t *outTargetSlot,
    int32_t *outGoalNodeId,
    int32_t *outCurrentNodeId,
    int32_t *outBuyWeaponId,
    int32_t *outIsShooting,
    int32_t *outIsReloading,
    int32_t *outIsDucking,
    int32_t *outIsJumping,
    int32_t *outHasLosToTarget,
    int32_t *outTaskId
  ) {
    Bot *b = (slot >= 1 && slot <= globals->maxClients) ? bots.FindBotByIndex (slot - 1) : nullptr;
    if (!b) return;

    const auto &cmd = g_bot_cmds[slot];
    const float maxSpd = b->pev->maxspeed > 1.0f ? b->pev->maxspeed : 250.0f;
    const float fwdNorm = ystl::clamp (b->move_speed_ / maxSpd, -1.0f, 1.0f);
    const float strNorm = ystl::clamp (b->strafe_speed_ / maxSpd, -1.0f, 1.0f);

    // Compute world-space wish direction in GARAM XZ plane from move_angles_ + move/strafe
    const float moveYawRad = b->move_angles_.y * kDegToRad;
    const float fwdGsX = cosf (moveYawRad);
    const float fwdGsY = sinf (moveYawRad);
    const float rightGsX = sinf (moveYawRad);
    const float rightGsY = -cosf (moveYawRad);
    float wishGsX = fwdGsX * fwdNorm + rightGsX * strNorm;
    float wishGsY = fwdGsY * fwdNorm + rightGsY * strNorm;
    const float wishLen = sqrtf (wishGsX * wishGsX + wishGsY * wishGsY);
    if (wishLen > 1e-4f) {
      wishGsX /= wishLen;
      wishGsY /= wishLen;
    }

    *outForward = fwdNorm;
    *outStrafe = strNorm;
    *outWishX = wishGsX;
    *outWishZ = -wishGsY;
    *outAimYawRad = goldSrcYawDegToGaramRad (b->pev->v_angle.y);
    *outAimPitchRad = goldSrcPitchDegToGaramRad (b->pev->v_angle.x);

    const int32_t btns = cmd.updated ? static_cast<int32_t> (cmd.buttons) : b->buttons_.Bits ();
    *outButtons = btns;

    int32_t targetSlot = 0;
    int32_t hasLos = 0;
    if (!game.IsNullEntity (b->enemy_.current)) {
      targetSlot = indexOfEdict (b->enemy_.current);
      float ax, ay, az, bx, by, bz;
      toGaram (b->GetEyesPos (), ax, ay, az);
      toGaram (b->enemy_.current->v.origin + b->enemy_.current->v.view_ofs, bx, by, bz);
      if (!segmentIntersectsSmoke (b->GetEyesPos (), b->enemy_.current->v.origin + b->enemy_.current->v.view_ofs) &&
          garam_has_los (ax, ay, az, bx, by, bz) != 0) {
        hasLos = 1;
      } else {
        targetSlot = 0;
      }
    }

    *outTargetSlot = targetSlot;
    *outHasLosToTarget = hasLos;
    *outGoalNodeId = b->chosen_goal_index_;
    *outCurrentNodeId = b->current_node_index_;
    *outBuyWeaponId = ystl::to_underlying (b->current_weapon_);
    *outIsShooting = (hasLos && ((btns & IN_ATTACK) != 0 || b->wants_to_fire_)) ? 1 : 0;
    *outIsReloading = ((btns & IN_RELOAD) != 0 || b->reload_data_.is_reloading) ? 1 : 0;
    *outIsDucking = ((btns & IN_DUCK) != 0) ? 1 : 0;
    *outIsJumping = ((btns & IN_JUMP) != 0) ? 1 : 0;
    *outTaskId = ystl::to_underlying (b->GetTaskId ());
  }
};

} // namespace bot

// ---------------------------------------------------------------------------
// Public C ABI exported from yapb_bot.wasm
// ---------------------------------------------------------------------------
struct alignas(4) BotWasmCommand {
  float moveForward;
  float moveStrafe;
  float wishDirX;
  float wishDirZ;
  float aimYawRad;
  float aimPitchRad;
  int32_t buttons;
  int32_t targetSlot;
  int32_t goalNodeId;
  int32_t currentNodeId;
  int32_t buyWeaponId;
  int32_t isShooting;
  int32_t isReloading;
  int32_t isDucking;
  int32_t isJumping;
  int32_t hasLosToTarget;
  int32_t taskId;
};

static bool g_initialized = false;

extern "C" {

__attribute__((export_name("yapb_alloc")))
void *yapb_alloc (int32_t size) {
  return size > 0 ? malloc (static_cast<size_t> (size)) : nullptr;
}

__attribute__((export_name("yapb_free")))
void yapb_free (void *ptr) {
  free (ptr);
}

__attribute__((export_name("yapb_init")))
int32_t yapb_init (int32_t maxClients, int32_t difficulty) {
  initEngineTables ();
  globals->maxClients = maxClients > 0 && maxClients <= 32 ? maxClients : 10;
  globals->maxEntities = kMaxBridgeEdicts;
  globals->time = 1.0f;
  globals->frametime = 1.0f / 64.0f;
  globals->mapname = g_map_name;

  bot::cvars.Register ();
  bot::cv_difficulty.Set (difficulty >= 0 && difficulty <= 4 ? difficulty : 2);
  bot::cv_smoke_grenade_checks.Set (2);
  bot::cv_quota.Set (0);
  bot::bstor.CheckInstallLocation ();
  bot::conf.InitWeapons ();
  bot::conf.LoadLogosConfig ();
  bot::conf.LoadDifficultyConfig ();
  bot::game.ClearGameFlag (bot::GameFlags::HasStudioModels);
  bot::game.AddGameFlag (bot::GameFlags::Modern);
  bot::game.LevelInitialize (g_edicts, kMaxBridgeEdicts);
  g_initialized = true;
  return 1;
}

__attribute__((export_name("yapb_reset_map")))
void yapb_reset_map (const char *mapName) {
  if (!g_initialized) yapb_init (10, 2);
  if (mapName && mapName[0]) {
    snprintf (g_map_name, sizeof (g_map_name), "%s", mapName);
  }
  globals->mapname = g_map_name;
  bot::bots.Destroy ();
  bot::ManagerHook::resetGraph ();
  for (int i = 0; i < kMaxSmokeSpheres; ++i) {
    g_smokes[i] = SmokeSphere {};
    g_edicts[kSmokeEdictStart + i].free = 1;
  }
  for (int i = 1; i <= 32; ++i) {
    g_edicts[i].free = 1;
    g_bot_cmds[i] = BotCommandSlot {};
  }
  bot::game.LevelInitialize (g_edicts, kMaxBridgeEdicts);
}

__attribute__((export_name("yapb_add_nav_node")))
void yapb_add_nav_node (int32_t id, float gx, float gy, float gz, int32_t flags, float radiusMeters) {
  bot::ManagerHook::addNavNode (id, gx, gy, gz, flags, radiusMeters);
}

__attribute__((export_name("yapb_connect_nav")))
void yapb_connect_nav (int32_t fromId, int32_t toId, int32_t flags, float distanceMeters) {
  bot::ManagerHook::connectNav (fromId, toId, flags, distanceMeters);
}

__attribute__((export_name("yapb_finalize_nav")))
void yapb_finalize_nav () {
  bot::ManagerHook::finalizeGraph ();
}

__attribute__((export_name("yapb_update_smoke_sphere")))
void yapb_update_smoke_sphere (int32_t id, float gx, float gy, float gz, float radiusMeters) {
  if (id < 0 || id >= kMaxSmokeSpheres) return;
  auto &s = g_smokes[id];
  s.active = (radiusMeters > 0.05f);
  s.gx = gx;
  s.gy = gy;
  s.gz = gz;
  s.gRadius = radiusMeters;
  s.gsCenter = toGoldSrc (gx, gy, gz);
  s.gsRadius = radiusMeters * kMetersToUnits;

  edict_t *e = &g_edicts[kSmokeEdictStart + id];
  if (s.active) {
    e->free = 0;
    e->v.pContainingEntity = e;
    e->v.classname = "grenade";
    e->v.model = "models/w_smokegrenade.mdl";
    e->v.flags = FL_ONGROUND;
    e->v.origin = s.gsCenter;
    bot::game_state.TrackSmokeDetonation (e, s.gsCenter);
  } else {
    e->free = 1;
  }
}

__attribute__((export_name("yapb_clear_smokes")))
void yapb_clear_smokes () {
  for (int i = 0; i < kMaxSmokeSpheres; ++i) {
    g_smokes[i] = SmokeSphere {};
    g_edicts[kSmokeEdictStart + i].free = 1;
  }
}

__attribute__((export_name("yapb_set_player_state")))
void yapb_set_player_state (
  int32_t slot, int32_t alive, int32_t team,
  float gx, float gy, float gz,
  float gvx, float gvy, float gvz,
  float garamYawRad, float garamPitchRad,
  float health, float armor,
  int32_t activeWeaponId, int32_t clip, int32_t reserve, int32_t cash,
  int32_t isBot, int32_t difficulty
) {
  bot::ManagerHook::syncPlayerState (
    slot, alive, team, gx, gy, gz, gvx, gvy, gvz,
    garamYawRad, garamPitchRad, health, armor,
    activeWeaponId, clip, reserve, cash, isBot, difficulty);
}

__attribute__((export_name("yapb_step_bot")))
void yapb_step_bot (int32_t slot, float dt, float gameTime) {
  bot::ManagerHook::stepBot (slot, dt, gameTime);
}

__attribute__((export_name("yapb_get_bot_command")))
int32_t yapb_get_bot_command (int32_t slot, BotWasmCommand *outCmd) {
  if (!outCmd || slot < 1 || slot > 32) return 0;
  memset (outCmd, 0, sizeof (BotWasmCommand));
  bot::ManagerHook::readBotCommand (
    slot,
    &outCmd->moveForward, &outCmd->moveStrafe,
    &outCmd->wishDirX, &outCmd->wishDirZ,
    &outCmd->aimYawRad, &outCmd->aimPitchRad,
    &outCmd->buttons,
    &outCmd->targetSlot,
    &outCmd->goalNodeId, &outCmd->currentNodeId,
    &outCmd->buyWeaponId,
    &outCmd->isShooting, &outCmd->isReloading, &outCmd->isDucking, &outCmd->isJumping,
    &outCmd->hasLosToTarget, &outCmd->taskId);
  return 1;
}

} // extern "C"
