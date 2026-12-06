// SPDX-License-Identifier: Unlicense
// Clean-room WASI compatibility pre-include for building YaPB as wasm32-wasi.
#pragma once

#if defined(__wasi__) || defined(__wasm__)
  #ifndef YSTL_ARCH_NON_X86
    #define YSTL_ARCH_NON_X86 1
  #endif
  #ifndef YSTL_DISABLE_SIMD
    #define YSTL_DISABLE_SIMD 1
  #endif

  #include <stddef.h>
  #include <stdint.h>
  #include <stdlib.h>
  #include <string.h>
  #include <stdio.h>
  #include <unistd.h>
  #include <errno.h>
  #include <time.h>
  #include <sys/types.h>
  #include <sys/socket.h>
  #include <sys/uio.h>
  #include <sys/time.h>
  #include <netinet/in.h>
  #include <arpa/inet.h>
  #include <netdb.h>
  #include <dlfcn.h>
  #include <fnmatch.h>

  #ifndef FNM_CASEFOLD
    #define FNM_CASEFOLD 0x10
  #endif
  #ifndef RTLD_NOW
    #define RTLD_NOW 2
  #endif
  #ifndef RTLD_LOCAL
    #define RTLD_LOCAL 0
  #endif
  #ifndef RTLD_DEEPBIND
    #define RTLD_DEEPBIND 0
  #endif
  #ifndef _SC_NPROCESSORS_ONLN
    #define _SC_NPROCESSORS_ONLN 84
  #endif

  #ifndef SOL_SOCKET
    #define SOL_SOCKET 1
  #endif
  #ifndef SO_ERROR
    #define SO_ERROR 4
  #endif
  #ifndef SO_RCVTIMEO
    #define SO_RCVTIMEO 20
  #endif
  #ifndef SO_SNDTIMEO
    #define SO_SNDTIMEO 21
  #endif
  #ifndef AI_ADDRCONFIG
    #define AI_ADDRCONFIG 0x0020
  #endif
  #ifndef AF_UNSPEC
    #define AF_UNSPEC 0
  #endif
  #ifndef SOCK_STREAM
    #define SOCK_STREAM 1
  #endif
  #ifndef SOCK_DGRAM
    #define SOCK_DGRAM 2
  #endif

  #ifdef __cplusplus
extern "C" {
  #endif

  struct Dl_info {
    const char *dli_fname;
    void *dli_fbase;
    const char *dli_sname;
    void *dli_saddr;
  };

  void *dlopen (const char *filename, int flags);
  void *dlsym (void *handle, const char *symbol);
  int dlclose (void *handle);
  int dladdr (const void *addr, struct Dl_info *info);

  int socket (int domain, int type, int protocol);
  int connect (int sockfd, const struct sockaddr *addr, socklen_t addrlen);
  int getsockopt (int sockfd, int level, int optname, void *optval, socklen_t *optlen);
  int setsockopt (int sockfd, int level, int optname, const void *optval, socklen_t optlen);
  ssize_t sendmsg (int sockfd, const struct msghdr *msg, int flags);
  ssize_t sendto (int sockfd, const void *buf, size_t len, int flags, const struct sockaddr *dest_addr, socklen_t addrlen);
  ssize_t recv (int sockfd, void *buf, size_t len, int flags);
  int getaddrinfo (const char *node, const char *service, const struct addrinfo *hints, struct addrinfo **res);
  void freeaddrinfo (struct addrinfo *res);
  const char *gai_strerror (int errcode);
  int mkstemp (char *tmpl);
  int fnmatch (const char *pattern, const char *string, int flags);

  #ifdef __cplusplus
}
  #endif
#endif
