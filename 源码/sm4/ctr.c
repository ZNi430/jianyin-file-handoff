#include "sm4.h"

static uint8_t buffer[32 + 1048576];

uint8_t *workspace(void)
{
    return buffer;
}

static void clear_bytes(void *data, unsigned length)
{
    volatile uint8_t *p = data;
    while (length--) *p++ = 0;
}

void block_test(unsigned inverse)
{
    uint32_t rk[32];
    sm4_key_expand(buffer, rk);
    if (inverse) sm4_decrypt_block(buffer + 16, buffer + 32, rk);
    else sm4_encrypt_block(buffer + 16, buffer + 32, rk);
    clear_bytes(rk, sizeof rk);
}

int ctr(uint32_t start, uint32_t size)
{
    if (size > 1048576 || (size && start > 0xffffffffu - (size-1)/16)) return 0;
    uint32_t rk[32];
    uint8_t stream[16];
    sm4_key_expand(buffer, rk);
    for (uint32_t offset = 0; offset < size; offset += 16, start++) {
        for (unsigned j = 0; j < 4; j++) buffer[31-j] = (uint8_t)(start >> (8*j));
        sm4_encrypt_block(buffer + 16, stream, rk);
        for (unsigned j = 0; j < 16 && offset+j < size; j++)
            buffer[32 + offset + j] ^= stream[j];
    }
    clear_bytes(rk, sizeof rk);
    clear_bytes(stream, sizeof stream);
    return 1;
}
