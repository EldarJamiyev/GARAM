// SPDX-License-Identifier: Unlicense
// Clean-room Metamod ABI definitions for GARAM WASM YaPB bridge.
#pragma once

#include <linkage/goldsrc.h>

#ifndef META_INTERFACE_VERSION
  #define META_INTERFACE_VERSION "5:13"
#endif

enum META_RES {
  MRES_UNSET = 0,
  MRES_IGNORED,
  MRES_HANDLED,
  MRES_OVERRIDE,
  MRES_SUPERCEDE
};

enum PLUG_LOADTIME {
  PT_NEVER = 0,
  PT_STARTUP,
  PT_CHANGELEVEL,
  PT_ANYTIME,
  PT_ANYPAUSE
};

struct plugin_info_t {
  const char *ifvers {};
  const char *name {};
  const char *version {};
  const char *date {};
  const char *author {};
  const char *url {};
  const char *logtag {};
  PLUG_LOADTIME loadable {};
  PLUG_LOADTIME unloadable {};
};

struct meta_globals_t {
  META_RES mres {};
  META_RES prev_mres {};
  META_RES status {};
  void *orig_ret {};
  void *override_ret {};
};

struct gamedll_funcs_t {
  DLL_FUNCTIONS *dllapi_table {};
  NEW_DLL_FUNCTIONS *newapi_table {};
};

struct mutil_funcs_t {
  void (*pfnLogConsole) (plugin_info_t *, const char *, ...) {};
  void (*pfnLogMessage) (plugin_info_t *, const char *, ...) {};
  void (*pfnLogError) (plugin_info_t *, const char *, ...) {};
  void (*pfnLogDeveloper) (plugin_info_t *, const char *, ...) {};
  void (*pfnCenterSay) (plugin_info_t *, const char *, ...) {};
  void (*pfnCenterSayParms) (plugin_info_t *, int, const char *, ...) {};
  void (*pfnCenterSayVarargs) (plugin_info_t *, int, const char *, va_list) {};
  int (*pfnCallGameEntity) (plugin_info_t *, const char *, entvars_t *) {};
  int (*pfnGetUserMsgID) (plugin_info_t *, const char *, int *) {};
  const char *(*pfnGetUserMsgName) (plugin_info_t *, int, int *) {};
  const char *(*pfnGetPluginPath) (plugin_info_t *) {};
  const char *(*pfnGetGameInfo) (plugin_info_t *, int) {};
  int (*pfnLoadPlugin) (plugin_info_t *, const char *, PLUG_LOADTIME, void **) {};
  int (*pfnUnloadPlugin) (plugin_info_t *, const char *, PLUG_LOADTIME, int) {};
  int (*pfnUnloadPluginByHandle) (plugin_info_t *, void *, PLUG_LOADTIME, int) {};
  const char *(*pfnIsQueryingClientCvar) (plugin_info_t *, const edict_t *) {};
  int (*pfnMakeRequestID) (plugin_info_t *) {};
  void (*pfnGetHookTables) (plugin_info_t *, enginefuncs_t **, DLL_FUNCTIONS **, NEW_DLL_FUNCTIONS **) {};
};

struct META_FUNCTIONS {
  int (*pfnGetEntityAPI) (DLL_FUNCTIONS *, int) {};
  int (*pfnGetEntityAPI_Post) (DLL_FUNCTIONS *, int) {};
  int (*pfnGetEntityAPI2) (DLL_FUNCTIONS *, int *) {};
  int (*pfnGetEntityAPI2_Post) (DLL_FUNCTIONS *, int *) {};
  int (*pfnGetNewDLLFunctions) (NEW_DLL_FUNCTIONS *, int *) {};
  int (*pfnGetNewDLLFunctions_Post) (NEW_DLL_FUNCTIONS *, int *) {};
  int (*pfnGetEngineFunctions) (enginefuncs_t *, int *) {};
  int (*pfnGetEngineFunctions_Post) (enginefuncs_t *, int *) {};
};

extern meta_globals_t *gpMetaGlobals;
extern gamedll_funcs_t *gpGamedllFuncs;
extern mutil_funcs_t *gpMetaUtilFuncs;
extern plugin_info_t Plugin_info;

#define PLID (&Plugin_info)
#define SET_META_RESULT(result) gpMetaGlobals->mres = (result)
#define RETURN_META(result) \
  do { \
    gpMetaGlobals->mres = (result); \
    return; \
  } while (0)
#define RETURN_META_VALUE(result, value) \
  do { \
    gpMetaGlobals->mres = (result); \
    return (value); \
  } while (0)
#define MDLL_FUNC gpGamedllFuncs->dllapi_table
#define MDLL_ClientConnect MDLL_FUNC->pfnClientConnect
#define MDLL_ClientPutInServer MDLL_FUNC->pfnClientPutInServer
#define MDLL_ClientCommand MDLL_FUNC->pfnClientCommand
#define MDLL_ClientDisconnect MDLL_FUNC->pfnClientDisconnect
#define MDLL_ClientKill MDLL_FUNC->pfnClientKill
#define MDLL_Spawn MDLL_FUNC->pfnSpawn
#define MDLL_ClientUserInfoChanged MDLL_FUNC->pfnClientUserInfoChanged
#define MDLL_KeyValue MDLL_FUNC->pfnKeyValue
#define MDLL_Use MDLL_FUNC->pfnUse
#define MDLL_Think MDLL_FUNC->pfnThink
#define MDLL_Touch MDLL_FUNC->pfnTouch
#define MDLL_Blocked MDLL_FUNC->pfnBlocked
#define MDLL_CallGameEntity gpMetaUtilFuncs->pfnCallGameEntity
#define MUTIL_CallGameEntity gpMetaUtilFuncs->pfnCallGameEntity
#define MUTIL_GetUserMsgID gpMetaUtilFuncs->pfnGetUserMsgID
#define GET_USER_MSG_ID gpMetaUtilFuncs->pfnGetUserMsgID
#define GET_USER_MSG_NAME gpMetaUtilFuncs->pfnGetUserMsgName
#define GET_PLUGIN_PATH gpMetaUtilFuncs->pfnGetPluginPath
