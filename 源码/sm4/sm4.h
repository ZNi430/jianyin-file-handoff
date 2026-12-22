/*
 * ============================================================================
 *  sm4.h —— SM4 分组密码（GB/T 32907—2016）核心接口
 * ----------------------------------------------------------------------------
 *  这里的代码是从 first.c（加密）和 second.c（解密）里原样抽取出来的，
 *  只是抽成"公共模块"，让验证程序（verify.c）和界面程序（gui.c）都能直接调用，
 *  不用把算法复制两遍。first.c / second.c 本身保持原样，依旧可以单独编译运行。
 *
 *  一次只处理一个 16 字节分组；多分组长消息需要上层工作模式（本实验不涉及）。
 * ============================================================================
 */

#ifndef SM4_H
#define SM4_H

#include <stdint.h>

#define SM4_BLOCK_SIZE 16   /* 分组长度 128 位 = 16 字节 */
#define SM4_KEY_SIZE   16   /* 密钥长度 128 位 = 16 字节 */
#define SM4_ROUNDS     32   /* 迭代轮数 32 轮           */

/* 密钥扩展：16 字节主密钥 → 32 个轮密钥 rk[0..31]（加解密共用） */
void sm4_key_expand(const uint8_t key[SM4_KEY_SIZE],
                    uint32_t rk[SM4_ROUNDS]);

/* 加密一个分组：明文 16 字节 → 密文 16 字节 */
void sm4_encrypt_block(const uint8_t in[SM4_BLOCK_SIZE],
                       uint8_t out[SM4_BLOCK_SIZE],
                       const uint32_t rk[SM4_ROUNDS]);

/* 解密一个分组：密文 16 字节 → 明文 16 字节（轮密钥倒着用，结构与加密相同） */
void sm4_decrypt_block(const uint8_t in[SM4_BLOCK_SIZE],
                       uint8_t out[SM4_BLOCK_SIZE],
                       const uint32_t rk[SM4_ROUNDS]);

#endif /* SM4_H */
