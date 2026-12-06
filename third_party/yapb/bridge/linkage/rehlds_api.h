// SPDX-License-Identifier: Unlicense
// Clean-room minimal ReHLDS interface stub for GARAM WASM YaPB bridge.
#pragma once

#include <stdint.h>

struct IGameClient;

struct RehldsFuncs {
  void (*DropClient) (IGameClient *cl, bool crash, const char *fmt, ...) {};
};

struct IRehldsServerStatic {
  virtual ~IRehldsServerStatic () = default;
  virtual int GetMaxClients () const { return 32; }
  virtual IGameClient *GetClient (int) const { return nullptr; }
};

struct IRehldsApi {
  virtual ~IRehldsApi () = default;
  virtual int GetMajorVersion () const { return 0; }
  virtual int GetMinorVersion () const { return 0; }
  virtual const RehldsFuncs *GetFuncs () const { return nullptr; }
  virtual IRehldsServerStatic *GetServerStatic () const { return nullptr; }
};
