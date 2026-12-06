// SPDX-License-Identifier: Unlicense
// Clean-room GoldSrc engine ABI definitions for GARAM WASM YaPB bridge.
#pragma once

#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <ystl/vector.h>

using vec_t = float;
using vec3_t = ystl::Vector;
using qboolean = int;
using byte = uint8_t;

#ifndef MAX_CLIENTS
  #define MAX_CLIENTS 32
#endif
#ifndef MAX_MAP_HULLS
  #define MAX_MAP_HULLS 4
#endif
#ifndef MAX_PATH
  #define MAX_PATH 260
#endif
#ifndef PATH_MAX
  #define PATH_MAX 4096
#endif
#ifndef MAX_LIGHTMAPS
  #define MAX_LIGHTMAPS 4
#endif
#ifndef MAX_PHYSENTS
  #define MAX_PHYSENTS 600
#endif
#ifndef MAX_AMMO_SLOTS
  #define MAX_AMMO_SLOTS 32
#endif
#ifndef MAX_LIGHTSTYLES
  #define MAX_LIGHTSTYLES 64
#endif
#ifndef MAX_LIGHTSTYLEVALUE
  #define MAX_LIGHTSTYLEVALUE 256
#endif
#ifndef MAX_ENT_LEAFS
  #define MAX_ENT_LEAFS 48
#endif

// Boolean conventions
constexpr int HLTrue = 1;
constexpr int HLFalse = 0;

// Input button bitflags (usercmd_t / entvars_t::button)
constexpr int32_t IN_ATTACK = (1 << 0);
constexpr int32_t IN_JUMP = (1 << 1);
constexpr int32_t IN_DUCK = (1 << 2);
constexpr int32_t IN_FORWARD = (1 << 3);
constexpr int32_t IN_BACK = (1 << 4);
constexpr int32_t IN_USE = (1 << 5);
constexpr int32_t IN_CANCEL = (1 << 6);
constexpr int32_t IN_LEFT = (1 << 7);
constexpr int32_t IN_RIGHT = (1 << 8);
constexpr int32_t IN_MOVELEFT = (1 << 9);
constexpr int32_t IN_MOVERIGHT = (1 << 10);
constexpr int32_t IN_ATTACK2 = (1 << 11);
constexpr int32_t IN_RUN = (1 << 12);
constexpr int32_t IN_RELOAD = (1 << 13);
constexpr int32_t IN_ALT1 = (1 << 14);
constexpr int32_t IN_SCORE = (1 << 15);

// Entity flags (entvars_t::flags)
constexpr int FL_FLY = (1 << 0);
constexpr int FL_SWIM = (1 << 1);
constexpr int FL_CONVEYOR = (1 << 2);
constexpr int FL_CLIENT = (1 << 3);
constexpr int FL_INWATER = (1 << 4);
constexpr int FL_MONSTER = (1 << 5);
constexpr int FL_GODMODE = (1 << 6);
constexpr int FL_NOTARGET = (1 << 7);
constexpr int FL_SKIPLOCALHOST = (1 << 8);
constexpr int FL_ONGROUND = (1 << 9);
constexpr int FL_PARTIALGROUND = (1 << 10);
constexpr int FL_WATERJUMP = (1 << 11);
constexpr int FL_FROZEN = (1 << 12);
constexpr int FL_FAKECLIENT = (1 << 13);
constexpr int FL_DUCKING = (1 << 14);
constexpr int FL_FLOAT = (1 << 15);
constexpr int FL_GRAPHED = (1 << 16);
constexpr int FL_PROXY = (1 << 24);
constexpr int FL_WORLDBRUSH = (1 << 25);
constexpr int FL_DORMANT = (1 << 29);
constexpr int FL_KILLME = (1 << 30);

// Solid types
constexpr int SOLID_NOT = 0;
constexpr int SOLID_TRIGGER = 1;
constexpr int SOLID_BBOX = 2;
constexpr int SOLID_SLIDEBOX = 3;
constexpr int SOLID_BSP = 4;

// Movetypes
constexpr int MOVETYPE_NONE = 0;
constexpr int MOVETYPE_WALK = 3;
constexpr int MOVETYPE_STEP = 4;
constexpr int MOVETYPE_FLY = 5;
constexpr int MOVETYPE_TOSS = 6;
constexpr int MOVETYPE_PUSH = 7;
constexpr int MOVETYPE_NOCLIP = 8;
constexpr int MOVETYPE_FLYMISSILE = 9;
constexpr int MOVETYPE_BOUNCE = 10;
constexpr int MOVETYPE_BOUNCEMISSILE = 11;
constexpr int MOVETYPE_FOLLOW = 12;
constexpr int MOVETYPE_PUSHSTEP = 13;

// Effects & Deadflags
constexpr int EF_DIMLIGHT = 4;
constexpr int EF_NODRAW = 128;
constexpr int DEAD_NO = 0;
constexpr int DEAD_DYING = 1;
constexpr int DEAD_DEAD = 2;
constexpr int DEAD_RESPAWNABLE = 3;

// Damage flags
constexpr float DAMAGE_NO = 0.0f;
constexpr float DAMAGE_YES = 1.0f;
constexpr float DAMAGE_AIM = 2.0f;

// Item flags
constexpr int ITEM_FLAG_NOFIREUNDERWATER = (1 << 5);

// Sound channels & attenuation
constexpr int CHAN_AUTO = 0;
constexpr int CHAN_WEAPON = 1;
constexpr int CHAN_VOICE = 2;
constexpr int CHAN_ITEM = 3;
constexpr int CHAN_BODY = 4;
constexpr float ATTN_NONE = 0.0f;
constexpr float ATTN_NORM = 0.8f;
constexpr float ATTN_STATIC = 1.25f;
constexpr float ATTN_IDLE = 2.0f;

// Temp entities & HUD print destinations
constexpr int SVC_TEMPENTITY = 23;
constexpr int TE_BEAMPOINTS = 0;
constexpr int TE_DECAL = 23;
constexpr int TE_TEXTMESSAGE = 29;
constexpr int TE_WORLDDECAL = 116;
constexpr int TE_WORLDDECALHIGH = 117;
constexpr int TE_DECALHIGH = 118;

constexpr int SF_BREAK_TRIGGER_ONLY = 1;
constexpr int SF_PUSH_BREAKABLE = 128;

constexpr int HUD_PRINTNOTIFY = 1;
constexpr int HUD_PRINTCONSOLE = 2;
constexpr int HUD_PRINTTALK = 3;
constexpr int HUD_PRINTCENTER = 4;

// Standard GoldSrc player hull extents
inline const vec3_t VEC_HULL_MIN (-16.0f, -16.0f, -36.0f);
inline const vec3_t VEC_HULL_MAX (16.0f, 16.0f, 36.0f);
inline const vec3_t VEC_DUCK_HULL_MIN (-16.0f, -16.0f, -18.0f);
inline const vec3_t VEC_DUCK_HULL_MAX (16.0f, 16.0f, 18.0f);

// Contents
constexpr int CONTENTS_EMPTY = -1;
constexpr int CONTENTS_SOLID = -2;
constexpr int CONTENTS_WATER = -3;
constexpr int CONTENTS_SLIME = -4;
constexpr int CONTENTS_LAVA = -5;
constexpr int CONTENTS_SKY = -6;
constexpr int CONTENTS_LADDER = -16;

// Trace flags & hull constants
constexpr int dont_ignore_monsters = 0;
constexpr int ignore_monsters = 1;
constexpr int missile = 2;
constexpr int ignore_glass = 0x100;

constexpr int point_hull = 0;
constexpr int human_hull = 1;
constexpr int large_hull = 2;
constexpr int head_hull = 3;

// Message destinations
constexpr int MSG_BROADCAST = 0;
constexpr int MSG_ONE = 1;
constexpr int MSG_ALL = 2;
constexpr int MSG_INIT = 3;
constexpr int MSG_PVS = 4;
constexpr int MSG_PAS = 5;
constexpr int MSG_ONE_UNRELIABLE = 8;

// Alert types
enum ALERT_TYPE {
  at_notice = 0,
  at_console,
  at_aiconsole,
  at_warning,
  at_error,
  at_logged
};

// Render modes
constexpr int kRenderNormal = 0;
constexpr int kRenderTransColor = 1;
constexpr int kRenderTransTexture = 2;
constexpr int kRenderGlow = 3;
constexpr int kRenderTransAlpha = 4;
constexpr int kRenderTransAdd = 5;

// Render FX
constexpr int kRenderFxNone = 0;
constexpr int kRenderFxHologram = 16;
constexpr int kRenderFxExplode = 17;
constexpr int kRenderFxGlowShell = 18;

// Surface flags
constexpr int SURF_DRAWTILED = 0x20;

// CVar flags
constexpr int FCVAR_ARCHIVE = (1 << 0);
constexpr int FCVAR_USERINFO = (1 << 1);
constexpr int FCVAR_SERVER = (1 << 2);
constexpr int FCVAR_EXTDLL = (1 << 3);
constexpr int FCVAR_PROTECTED = (1 << 5);
constexpr int FCVAR_SPONLY = (1 << 6);
constexpr int FCVAR_PRINTABLEONLY = (1 << 7);
constexpr int FCVAR_UNLOGGED = (1 << 8);

struct edict_t;

struct globalvars_t;
extern globalvars_t *globals;

// Engine string handle wrapper
struct string_t {
  int32_t value {};

  constexpr string_t () = default;
  constexpr string_t (int32_t v) : value (v) {}
  string_t (const char *s) : value (s ? static_cast<int32_t> (reinterpret_cast<uintptr_t> (s)) : 0) {}

  string_t &operator= (const char *s) {
    value = s ? static_cast<int32_t> (reinterpret_cast<uintptr_t> (s)) : 0;
    return *this;
  }

  operator int32_t () const {
    return value;
  }

  static const char *from (int32_t id);

  const char *chars (size_t offset = 0) const {
    const char *p = from (value);
    if (!p || !p[0]) {
      return "";
    }
    if (offset > 0) {
      size_t len = strlen (p);
      return offset < len ? p + offset : "";
    }
    return p;
  }

  ystl::StringRef str (size_t offset = 0) const {
    return ystl::StringRef (chars (offset));
  }

  bool empty () const {
    return chars ()[0] == '\0';
  }
};

struct globalvars_t {
  float time {};
  float frametime {};
  float force_retouch {};
  string_t mapname {};
  string_t startspot {};
  float deathmatch {};
  float coop {};
  float teamplay {};
  float serverflags {};
  float found_secrets {};
  vec3_t v_forward {};
  vec3_t v_up {};
  vec3_t v_right {};
  float trace_allsolid {};
  float trace_startsolid {};
  float trace_fraction {};
  vec3_t trace_endpos {};
  vec3_t trace_plane_normal {};
  float trace_plane_dist {};
  edict_t *trace_ent {};
  float trace_inopen {};
  float trace_inwater {};
  int trace_hitgroup {};
  int trace_flags {};
  int msg_entity {};
  int cdAudioTrack {};
  int maxClients {};
  int maxEntities {};
  const char *pStringBase {};
  void *pSaveData {};
  vec3_t vecLandmarkOffset {};
};

inline const char *string_t::from (int32_t id) {
  if (id == 0) {
    return "";
  }
  if (globals && globals->pStringBase) {
    return globals->pStringBase + id;
  }
  return reinterpret_cast<const char *> (static_cast<uintptr_t> (id));
}

struct entvars_t {
  string_t classname {};
  string_t globalname {};
  vec3_t origin {};
  vec3_t oldorigin {};
  vec3_t velocity {};
  vec3_t basevelocity {};
  vec3_t clbasevelocity {};
  vec3_t movedir {};
  vec3_t angles {};
  vec3_t avelocity {};
  vec3_t punchangle {};
  vec3_t v_angle {};
  vec3_t endpos {};
  vec3_t startpos {};
  float impacttime {};
  float starttime {};
  int fixangle {};
  float idealpitch {};
  float pitch_speed {};
  float ideal_yaw {};
  float yaw_speed {};
  int modelindex {};
  string_t model {};
  string_t viewmodel {};
  string_t weaponmodel {};
  vec3_t absmin {};
  vec3_t absmax {};
  vec3_t mins {};
  vec3_t maxs {};
  vec3_t size {};
  float ltime {};
  float nextthink {};
  int movetype {};
  int solid {};
  int skin {};
  int body {};
  int effects {};
  float gravity {};
  float friction {};
  int light_level {};
  int sequence {};
  int gaitsequence {};
  float frame {};
  float animtime {};
  float framerate {};
  byte controller[4] {};
  byte blending[2] {};
  float scale {};
  int rendermode {};
  float renderamt {};
  vec3_t rendercolor {};
  int renderfx {};
  float health {};
  float frags {};
  int weapons {};
  float takedamage {};
  int deadflag {};
  vec3_t view_ofs {};
  int button {};
  int impulse {};
  edict_t *chain {};
  edict_t *dmg_inflictor {};
  edict_t *enemy {};
  edict_t *aiment {};
  edict_t *owner {};
  edict_t *groundentity {};
  int spawnflags {};
  int flags {};
  int colormap {};
  int team {};
  float max_health {};
  float teleport_time {};
  float armortype {};
  float armorvalue {};
  int waterlevel {};
  int watertype {};
  string_t target {};
  string_t targetname {};
  string_t netname {};
  string_t message {};
  float dmg_take {};
  float dmg_save {};
  float dmg {};
  float dmgtime {};
  string_t noise {};
  string_t noise1 {};
  string_t noise2 {};
  string_t noise3 {};
  float speed {};
  float air_finished {};
  float pain_finished {};
  float radsuit_finished {};
  edict_t *pContainingEntity {};
  int playerclass {};
  float maxspeed {};
  float fov {};
  int weaponanim {};
  int pushmsec {};
  int bInDuck {};
  int flTimeStepSound {};
  int flSwimTime {};
  int flDuckTime {};
  int iStepLeft {};
  float flFallVelocity {};
  int gamestate {};
  int oldbuttons {};
  int groupinfo {};
  int iuser1 {};
  int iuser2 {};
  int iuser3 {};
  int iuser4 {};
  float fuser1 {};
  float fuser2 {};
  float fuser3 {};
  float fuser4 {};
  vec3_t vuser1 {};
  vec3_t vuser2 {};
  vec3_t vuser3 {};
  vec3_t vuser4 {};
  edict_t *euser1 {};
  edict_t *euser2 {};
  edict_t *euser3 {};
  edict_t *euser4 {};
};

struct link_t {
  link_t *prev {};
  link_t *next {};
};

struct edict_t {
  qboolean free {};
  int serialnumber {};
  link_t area {};
  int headnode {};
  int num_leafs {};
  short leafnums[48] {};
  float freetime {};
  void *pvPrivateData {};
  entvars_t v {};
};

struct TraceResult {
  int fAllSolid {};
  int fStartSolid {};
  int fInOpen {};
  int fInWater {};
  float flFraction {};
  vec3_t vecEndPos {};
  float flPlaneDist {};
  vec3_t vecPlaneNormal {};
  edict_t *pHit {};
  int iHitgroup {};
};

struct cvar_t {
  const char *name {};
  const char *string {};
  int flags {};
  float value {};
  cvar_t *next {};
};

struct usercmd_t {
  short lerp_msec {};
  byte msec {};
  vec3_t viewangles {};
  float forwardmove {};
  float sidemove {};
  float upmove {};
  byte lightlevel {};
  unsigned short buttons {};
  byte impulse {};
  byte weaponselect {};
  int impact_index {};
  vec3_t impact_position {};
};

struct KeyValueData {
  const char *szClassName {};
  const char *szKeyName {};
  const char *szValue {};
  int32_t fHandled {};
};

struct hudtextparms_t {
  float x {};
  float y {};
  int effect {};
  byte r1 {}, g1 {}, b1 {}, a1 {};
  byte r2 {}, g2 {}, b2 {}, a2 {};
  float fadeinTime {};
  float fadeoutTime {};
  float holdTime {};
  float fxTime {};
  int channel {};
};

struct customization_t;
struct playermove_t;
struct sequenceEntry_s;
struct sentenceEntry_s;
struct entity_state_t;
struct clientdata_t;
struct weapon_data_t;

struct studiohdr_t {
  int id {};
  int version {};
  char name[64] {};
  int length {};
  vec3_t eyeposition {};
  vec3_t min {};
  vec3_t max {};
  vec3_t bbmin {};
  vec3_t bbmax {};
  int flags {};
  int numbones {};
  int boneindex {};
  int numbonecontrollers {};
  int bonecontrollerindex {};
  int numhitboxes {};
  int hitboxindex {};
};

struct mstudiobbox_t {
  int bone {};
  int group {};
  vec3_t bbmin {};
  vec3_t bbmax {};
};

struct color24 {
  byte r {}, g {}, b {};
};

struct lightstyle_t {
  int length {};
  char map[64] {};
};

struct mplane_t {
  vec3_t normal {};
  float dist {};
  byte type {};
  byte signbits {};
  byte pad[2] {};
};

struct mtexinfo_t {
  float vecs[2][4] {};
  float mipadjust {};
  void *texture {};
  int flags {};
};

struct mnode_t {
  int contents {};
  int visframe {};
  short minmaxs[6] {};
  mnode_t *parent {};
  mplane_t *plane {};
  mnode_t *children[2] {};
  unsigned short firstsurface {};
  unsigned short numsurfaces {};
};

struct mnode_hw_t {
  int contents {};
  int visframe {};
  float minmaxs[6] {};
  mnode_hw_t *parent {};
  mplane_t *plane {};
  mnode_hw_t *children[2] {};
  unsigned short firstsurface {};
  unsigned short numsurfaces {};
};

struct msurface_t {
  int visframe {};
  int dlightframe {};
  int dlightbits {};
  mplane_t *plane {};
  int flags {};
  int firstedge {};
  int numedges {};
  struct msurface_t *texturechain {};
  short texturemins[2] {};
  short extents[2] {};
  int light_s {};
  int light_t {};
  void *polys {};
  void *texturechain2 {};
  mtexinfo_t *texinfo {};
  int dlightframe2 {};
  int dlightbits2 {};
  byte styles[MAX_LIGHTMAPS] {};
  int cached_light[MAX_LIGHTMAPS] {};
  qboolean cached_dlight {};
  color24 *samples {};
};

using msurface_hw_t = msurface_t;
using msurface_hw_hl25_t = msurface_t;
using msurface_gc_t = msurface_t;
using msurface_spark_hw_t = msurface_t;

struct model_t {
  char name[64] {};
  qboolean needload {};
  int type {};
  int numframes {};
  int synctype {};
  int flags {};
  vec3_t mins {};
  vec3_t maxs {};
  float radius {};
  int firstmodelsurface {};
  int nummodelsurfaces {};
  int numsubmodels {};
  void *submodels {};
  int numplanes {};
  mplane_t *planes {};
  int numleafs {};
  void *leafs {};
  int numvertexes {};
  void *vertexes {};
  int numedges {};
  void *edges {};
  int numnodes {};
  mnode_t *nodes {};
  int numtexinfo {};
  mtexinfo_t *texinfo {};
  int numsurfaces {};
  msurface_t *surfaces {};
  int numsurfedges {};
  int *surfedges {};
  int numclipnodes {};
  void *clipnodes {};
  int nummarksurfaces {};
  msurface_t **marksurfaces {};
  byte *lightdata {};
  void *visdata {};
  void *entities {};
  void *cache {};
};

struct enginefuncs_t {
  int (*pfnPrecacheModel) (const char *s) {};
  int (*pfnPrecacheSound) (const char *s) {};
  void (*pfnSetModel) (edict_t *e, const char *m) {};
  int (*pfnModelIndex) (const char *m) {};
  int (*pfnModelFrames) (int modelIndex) {};
  void (*pfnSetSize) (edict_t *e, const float *rgflMin, const float *rgflMax) {};
  void (*pfnChangeLevel) (const char *s1, const char *s2) {};
  void (*pfnGetSpawnParms) (edict_t *ent) {};
  void (*pfnSaveSpawnParms) (edict_t *ent) {};
  float (*pfnVecToYaw) (const float *rgflVector) {};
  void (*pfnVecToAngles) (const float *rgflVectorIn, float *rgflVectorOut) {};
  void (*pfnMoveToOrigin) (edict_t *ent, const float *pflGoal, float dist, int iMoveType) {};
  void (*pfnChangeYaw) (edict_t *ent) {};
  void (*pfnChangePitch) (edict_t *ent) {};
  edict_t *(*pfnFindEntityByString) (edict_t *pEdictStartSearchAfter, const char *pszField, const char *pszValue) {};
  int (*pfnGetEntityIllum) (edict_t *pEnt) {};
  edict_t *(*pfnFindEntityInSphere) (edict_t *pEdictStartSearchAfter, const float *org, float rad) {};
  edict_t *(*pfnFindClientInPVS) (edict_t *pEdict) {};
  edict_t *(*pfnEntitiesInPVS) (edict_t *pplayer) {};
  void (*pfnMakeVectors) (const float *rgflVector) {};
  void (*pfnAngleVectors) (const float *rgflVector, float *forward, float *right, float *up) {};
  edict_t *(*pfnCreateEntity) () {};
  void (*pfnRemoveEntity) (edict_t *e) {};
  edict_t *(*pfnCreateNamedEntity) (string_t className) {};
  void (*pfnMakeStatic) (edict_t *ent) {};
  int (*pfnEntIsOnFloor) (edict_t *e) {};
  int (*pfnDropToFloor) (edict_t *e) {};
  int (*pfnWalkMove) (edict_t *ent, float yaw, float dist, int iMode) {};
  void (*pfnSetOrigin) (edict_t *e, const float *rgflOrigin) {};
  void (*pfnEmitSound) (edict_t *entity, int channel, const char *sample, float volume, float attenuation, int fFlags, int pitch) {};
  void (*pfnEmitAmbientSound) (edict_t *entity, float *pos, const char *samp, float vol, float attenuation, int fFlags, int pitch) {};
  void (*pfnTraceLine) (const float *v1, const float *v2, int fNoMonsters, edict_t *pentToSkip, TraceResult *ptr) {};
  void (*pfnTraceToss) (edict_t *pent, edict_t *pentToIgnore, TraceResult *ptr) {};
  int (*pfnTraceMonsterHull) (edict_t *pEdict, const float *v1, const float *v2, int fNoMonsters, edict_t *pentToSkip, TraceResult *ptr) {};
  void (*pfnTraceHull) (const float *v1, const float *v2, int fNoMonsters, int hullNumber, edict_t *pentToSkip, TraceResult *ptr) {};
  void (*pfnTraceModel) (const float *v1, const float *v2, int hullNumber, edict_t *pent, TraceResult *ptr) {};
  const char *(*pfnTraceTexture) (edict_t *pTextureEntity, const float *v1, const float *v2) {};
  void (*pfnTraceSphere) (const float *v1, const float *v2, int fNoMonsters, float radius, edict_t *pentToSkip, TraceResult *ptr) {};
  void (*pfnGetAimVector) (edict_t *ent, float speed, float *rgflReturn) {};
  void (*pfnServerCommand) (const char *str) {};
  void (*pfnServerExecute) () {};
  void (*pfnClientCommand) (edict_t *pEdict, const char *szFmt, ...) {};
  void (*pfnParticleEffect) (const float *org, const float *dir, float color, float count) {};
  void (*pfnLightStyle) (int style, const char *val) {};
  int (*pfnDecalIndex) (const char *name) {};
  int (*pfnPointContents) (const float *rgflVector) {};
  void (*pfnMessageBegin) (int msg_dest, int msg_type, const float *pOrigin, edict_t *ed) {};
  void (*pfnMessageEnd) () {};
  void (*pfnWriteByte) (int iValue) {};
  void (*pfnWriteChar) (int iValue) {};
  void (*pfnWriteShort) (int iValue) {};
  void (*pfnWriteLong) (int iValue) {};
  void (*pfnWriteAngle) (float flValue) {};
  void (*pfnWriteCoord) (float flValue) {};
  void (*pfnWriteString) (const char *sz) {};
  void (*pfnWriteEntity) (int iValue) {};
  void (*pfnCVarRegister) (cvar_t *pCvar) {};
  float (*pfnCVarGetFloat) (const char *szVarName) {};
  const char *(*pfnCVarGetString) (const char *szVarName) {};
  void (*pfnCVarSetFloat) (const char *szVarName, float flValue) {};
  void (*pfnCVarSetString) (const char *szVarName, const char *szValue) {};
  void (*pfnAlertMessage) (ALERT_TYPE atype, const char *szFmt, ...) {};
  void (*pfnEngineFprintf) (void *pfile, const char *szFmt, ...) {};
  void *(*pfnPvAllocEntPrivateData) (edict_t *pEdict, int32_t cb) {};
  void *(*pfnPvEntPrivateData) (edict_t *pEdict) {};
  void (*pfnFreeEntPrivateData) (edict_t *pEdict) {};
  const char *(*pfnSzFromIndex) (int iString) {};
  int (*pfnAllocString) (const char *szValue) {};
  struct entvars_t *(*pfnGetVarsOfEnt) (edict_t *pEdict) {};
  edict_t *(*pfnPEntityOfEntOffset) (int iEntOffset) {};
  int (*pfnEntOffsetOfPEntity) (const edict_t *pEdict) {};
  int (*pfnIndexOfEdict) (const edict_t *pEdict) {};
  edict_t *(*pfnPEntityOfEntIndex) (int iEntIndex) {};
  edict_t *(*pfnFindEntityByVars) (struct entvars_t *pvars) {};
  void *(*pfnGetModelPtr) (edict_t *pEdict) {};
  int (*pfnRegUserMsg) (const char *pszName, int iSize) {};
  void (*pfnAnimationAutomove) (const edict_t *pEdict, float flTime) {};
  void (*pfnGetBonePosition) (const edict_t *pEdict, int iBone, float *rgflOrigin, float *rgflAngles) {};
  uint32_t (*pfnFunctionFromName) (const char *pName) {};
  const char *(*pfnNameForFunction) (uint32_t function) {};
  void (*pfnClientPrintf) (edict_t *pEdict, int ptype, const char *szMsg) {};
  void (*pfnServerPrint) (const char *szMsg) {};
  const char *(*pfnCmd_Args) () {};
  const char *(*pfnCmd_Argv) (int argc) {};
  int (*pfnCmd_Argc) () {};
  void (*pfnGetAttachment) (const edict_t *pEdict, int iAttachment, float *rgflOrigin, float *rgflAngles) {};
  void (*pfnCRC32_Init) (uint32_t *pulCRC) {};
  void (*pfnCRC32_ProcessBuffer) (uint32_t *pulCRC, void *p, int len) {};
  void (*pfnCRC32_ProcessByte) (uint32_t *pulCRC, unsigned char ch) {};
  uint32_t (*pfnCRC32_Final) (uint32_t pulCRC) {};
  int32_t (*pfnRandomLong) (int32_t lLow, int32_t lHigh) {};
  float (*pfnRandomFloat) (float flLow, float flHigh) {};
  void (*pfnSetView) (const edict_t *pClient, const edict_t *pViewent) {};
  float (*pfnTime) () {};
  void (*pfnCrosshairAngle) (const edict_t *pClient, float pitch, float yaw) {};
  byte *(*pfnLoadFileForMe) (const char *filename, int *pLength) {};
  void (*pfnFreeFile) (void *buffer) {};
  void (*pfnEndSection) (const char *pszSectionName) {};
  int (*pfnCompareFileTime) (const char *filename1, const char *filename2, int *iCompare) {};
  void (*pfnGetGameDir) (char *szGetGameDir) {};
  void (*pfnCvar_RegisterVariable) (cvar_t *variable) {};
  void (*pfnFadeClientVolume) (const edict_t *pEdict, int fadePercent, int fadeOutSeconds, int holdTime, int fadeHoldSeconds) {};
  void (*pfnSetClientMaxspeed) (const edict_t *pEdict, float fNewMaxspeed) {};
  edict_t *(*pfnCreateFakeClient) (const char *netname) {};
  void (*pfnRunPlayerMove) (edict_t *fakeclient, const float *viewangles, float forwardmove, float sidemove, float upmove, unsigned short buttons, byte impulse, byte msec) {};
  int (*pfnNumberOfEntities) () {};
  char *(*pfnGetInfoKeyBuffer) (edict_t *e) {};
  const char *(*pfnInfoKeyValue) (char *infobuffer, const char *key) {};
  void (*pfnSetKeyValue) (char *infobuffer, const char *key, const char *value) {};
  void (*pfnSetClientKeyValue) (int clientIndex, char *infobuffer, const char *key, const char *value) {};
  int (*pfnIsMapValid) (const char *filename) {};
  void (*pfnStaticDecal) (const float *origin, int decalIndex, int entityIndex, int modelIndex) {};
  int (*pfnPrecacheGeneric) (const char *s) {};
  int (*pfnGetPlayerUserId) (edict_t *e) {};
  void (*pfnBuildSoundMsg) (edict_t *entity, int channel, const char *sample, float volume, float attenuation, int fFlags, int pitch, int msg_dest, int msg_type, const float *pOrigin, edict_t *ed) {};
  int (*pfnIsDedicatedServer) () {};
  cvar_t *(*pfnCVarGetPointer) (const char *szVarName) {};
  unsigned int (*pfnGetPlayerWONId) (edict_t *e) {};
  void (*pfnInfo_RemoveKey) (char *s, const char *key) {};
  const char *(*pfnGetPhysicsKeyValue) (const edict_t *pClient, const char *key) {};
  void (*pfnSetPhysicsKeyValue) (const edict_t *pClient, const char *key, const char *value) {};
  const char *(*pfnGetPhysicsInfoString) (const edict_t *pClient) {};
  unsigned short (*pfnPrecacheEvent) (int type, const char *psz) {};
  void (*pfnPlaybackEvent) (int flags, const edict_t *pInvoker, unsigned short eventindex, float delay, float *origin, float *angles, float fparam1, float fparam2, int iparam1, int iparam2, int bparam1, int bparam2) {};
  unsigned char *(*pfnSetFatPVS) (const float *org) {};
  unsigned char *(*pfnSetFatPAS) (const float *org) {};
  int (*pfnCheckVisibility) (const edict_t *entity, unsigned char *pset) {};
  void (*pfnDeltaSetField) (void *pFields, const char *fieldname) {};
  void (*pfnDeltaUnsetField) (void *pFields, const char *fieldname) {};
  void (*pfnDeltaAddEncoder) (const char *name, void (*conditionalencode)(void *pFields, const unsigned char *from, const unsigned char *to)) {};
  int (*pfnGetCurrentPlayer) () {};
  int (*pfnCanSkipPlayer) (const edict_t *player) {};
  int (*pfnDeltaFindField) (void *pFields, const char *fieldname) {};
  void (*pfnDeltaSetFieldByIndex) (void *pFields, int fieldNumber) {};
  void (*pfnDeltaUnsetFieldByIndex) (void *pFields, int fieldNumber) {};
  void (*pfnSetGroupMask) (int mask, int op) {};
  int (*pfnCreateInstancedBaseline) (int classname, struct entity_state_t *baseline) {};
  void (*pfnCvar_DirectSet) (cvar_t *var, const char *value) {};
  void (*pfnForceUnmodified) (int type, float *mins, float *maxs, const char *filename) {};
  void (*pfnGetPlayerStats) (const edict_t *pClient, int *ping, int *packet_loss) {};
  void (*pfnAddServerCommand) (const char *cmd_name, void (*function)()) {};
  qboolean (*pfnVoice_GetClientListening) (int iReceiver, int iSender) {};
  qboolean (*pfnVoice_SetClientListening) (int iReceiver, int iSender, qboolean bListen) {};
  const char *(*pfnGetPlayerAuthId) (edict_t *e) {};
  sequenceEntry_s *(*pfnSequenceGet) (const char *fileName, const char *entryName) {};
  sentenceEntry_s *(*pfnSequencePickSentence) (const char *groupName, int pickMethod, int *picked) {};
  int (*pfngetfilesize) (const char *filename) {};
  unsigned int (*pfnGetApproxWavePlayLen) (const char *filepath) {};
  int (*pfnIsCareerMatch) () {};
  int (*pfnGetLocalizedStringLength) (const char *label) {};
  void (*pfnRegisterTutorMessageShown) (int mid) {};
  int (*pfnGetTimesTutorMessageShown) (int mid) {};
  void (*pfnProcessTutorMessageDecayBuffer) (int *buffer, int bufferLength) {};
  void (*pfnConstructTutorMessageDecayBuffer) (int *buffer, int bufferLength) {};
  void (*pfnResetTutorMessageDecayData) () {};
  void (*pfnQueryClientCvarValue) (const edict_t *player, const char *cvarName) {};
  void (*pfnQueryClientCvarValue2) (const edict_t *player, const char *cvarName, int requestID) {};
  int (*pfnCheckParm) (const char *pchCmdLineToken, char **ppnext) {};
};

struct DLL_FUNCTIONS {
  void (*pfnGameInit) () {};
  int (*pfnSpawn) (edict_t *pent) {};
  void (*pfnThink) (edict_t *pent) {};
  void (*pfnUse) (edict_t *pentUsed, edict_t *pentOther) {};
  void (*pfnTouch) (edict_t *pentTouched, edict_t *pentOther) {};
  void (*pfnBlocked) (edict_t *pentBlocked, edict_t *pentOther) {};
  void (*pfnKeyValue) (edict_t *pentKeyvalue, KeyValueData *pkvd) {};
  void (*pfnSave) (edict_t *pent, void *pSaveData) {};
  int (*pfnRestore) (edict_t *pent, void *pSaveData, int globalEntity) {};
  void (*pfnSetAbsBox) (edict_t *pent) {};
  void (*pfnSaveWriteFields) (void *pSaveData, const char *pname, void *pBaseData, void *pFields, int fieldCount) {};
  void (*pfnSaveReadFields) (void *pSaveData, const char *pname, void *pBaseData, void *pFields, int fieldCount) {};
  void (*pfnSaveGlobalState) (void *pSaveData) {};
  void (*pfnRestoreGlobalState) (void *pSaveData) {};
  void (*pfnResetGlobalState) () {};
  qboolean (*pfnClientConnect) (edict_t *pEntity, const char *pszName, const char *pszAddress, char szRejectReason[128]) {};
  void (*pfnClientDisconnect) (edict_t *pEntity) {};
  void (*pfnClientKill) (edict_t *pEntity) {};
  void (*pfnClientPutInServer) (edict_t *pEntity) {};
  void (*pfnClientCommand) (edict_t *pEntity) {};
  void (*pfnClientUserInfoChanged) (edict_t *pEntity, char *infobuffer) {};
  void (*pfnServerActivate) (edict_t *pEdictList, int edictCount, int clientMax) {};
  void (*pfnServerDeactivate) () {};
  void (*pfnPlayerPreThink) (edict_t *pEntity) {};
  void (*pfnPlayerPostThink) (edict_t *pEntity) {};
  void (*pfnStartFrame) () {};
  void (*pfnParmsNewLevel) () {};
  void (*pfnParmsChangeLevel) () {};
  const char *(*pfnGetGameDescription) () {};
  void (*pfnPlayerCustomization) (edict_t *pEntity, customization_t *pCustom) {};
  void (*pfnSpectatorConnect) (edict_t *pEntity) {};
  void (*pfnSpectatorDisconnect) (edict_t *pEntity) {};
  void (*pfnSpectatorThink) (edict_t *pEntity) {};
  void (*pfnSys_Error) (const char *error_string) {};
  void (*pfnPM_Move) (playermove_t *ppmove, qboolean server) {};
  void (*pfnPM_Init) (playermove_t *ppmove) {};
  char (*pfnPM_FindTextureType) (const char *name) {};
  void (*pfnSetupVisibility) (edict_t *pViewEntity, edict_t *pClient, unsigned char **pvs, unsigned char **pas) {};
  void (*pfnUpdateClientData) (const edict_t *ent, int sendweapons, clientdata_t *cd) {};
  int (*pfnAddToFullPack) (entity_state_t *state, int e, edict_t *ent, edict_t *host, int hostflags, int player, unsigned char *pSet) {};
  void (*pfnCreateBaseline) (int player, int eindex, entity_state_t *baseline, edict_t *entity, int playermodelindex, vec3_t player_mins, vec3_t player_maxs) {};
  void (*pfnRegisterEncoders) () {};
  int (*pfnGetWeaponData) (edict_t *player, weapon_data_t *info) {};
  void (*pfnCmdStart) (const edict_t *player, usercmd_t *cmd, unsigned int random_seed) {};
  void (*pfnCmdEnd) (const edict_t *player) {};
  int (*pfnConnectionlessPacket) (const struct netadr_s *net_from, const char *args, char *response_buffer, int *response_buffer_size) {};
  int (*pfnGetHullBounds) (int hullnumber, float *mins, float *maxs) {};
  void (*pfnCreateInstancedBaselines) () {};
  int (*pfnInconsistentFile) (const edict_t *player, const char *filename, char *disconnect_message) {};
  int (*pfnAllowLagCompensation) () {};
};

struct NEW_DLL_FUNCTIONS {
  void (*pfnOnFreeEntPrivateData) (edict_t *pEnt) {};
  void (*pfnGameShutdown) () {};
  int (*pfnShouldCollide) (edict_t *pentTouched, edict_t *pentOther) {};
  void (*pfnCvarValue) (const edict_t *pEnt, const char *value) {};
  void (*pfnCvarValue2) (const edict_t *pEnt, int requestID, const char *cvarName, const char *value) {};
};

using gamefuncs_t = DLL_FUNCTIONS;
using newgamefuncs_t = NEW_DLL_FUNCTIONS;
using ENTITY_INIT = void (*) (entvars_t *);

extern enginefuncs_t engfuncs;
extern gamefuncs_t dllapi;
extern newgamefuncs_t newapi;

constexpr int INTERFACE_VERSION = 140;
constexpr int NEW_DLL_FUNCTIONS_VERSION = 1;
