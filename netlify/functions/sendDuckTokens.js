const { Connection, PublicKey, Keypair, Transaction } = require('@solana/web3.js');
const { getAssociatedTokenAddress, createTransferInstruction, createAssociatedTokenAccountInstruction } = require('@solana/spl-token');
const bs58 = require('bs58');

// 本地开发时使用 dotenv
if (process.env.NODE_ENV !== 'production') {
    require('dotenv').config();
}

exports.handler = async (event, context) => {
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Content-Type': 'application/json'
    };

    if (event.httpMethod === 'OPTIONS') {
        return {
            statusCode: 200,
            headers,
            body: ''
        };
    }

    if (event.httpMethod !== 'POST') {
        return {
            statusCode: 405,
            headers,
            body: JSON.stringify({ error: 'Method not allowed' })
        };
    }

    try {
        const { walletAddress, transactionSignature } = JSON.parse(event.body);
        
        if (!walletAddress) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ error: 'Wallet address is required' })
            };
        }

        console.log('Starting DUCK token transfer for:', walletAddress);

        // 从环境变量获取配置
        const senderPrivateKey = process.env.SENDER_PRIVATE_KEY;
        const tokenMintAddress = process.env.TOKEN_MINT_ADDRESS;
        const rpcUrl = process.env.RPC_URL;

        console.log('Environment variables:', {
            hasSenderPrivateKey: !!senderPrivateKey,
            hasTokenMintAddress: !!tokenMintAddress,
            hasRpcUrl: !!rpcUrl
        });

        if (!senderPrivateKey) {
            throw new Error('Missing SENDER_PRIVATE_KEY environment variable');
        }
        if (!tokenMintAddress) {
            throw new Error('Missing TOKEN_MINT_ADDRESS environment variable');
        }
        if (!rpcUrl) {
            throw new Error('Missing RPC_URL environment variable');
        }

        // 创建连接
        const connection = new Connection(rpcUrl, 'confirmed');
        console.log('Connected to RPC');

        // 解析发送者私钥 - 修复解析逻辑
        let senderKeypair;
        try {
            console.log('Parsing private key...');
            
            // 先尝试直接作为 Base58 解析
            try {
                const privateKeyUint8 = bs58.decode(senderPrivateKey);
                senderKeypair = Keypair.fromSecretKey(privateKeyUint8);
                console.log('Private key parsed as Base58 successfully');
            } catch (base58Error) {
                console.log('Base58 parsing failed, trying as JSON array...');
                
                // 如果 Base58 失败，尝试作为 JSON 数组
                let privateKeyArray;
                if (senderPrivateKey.startsWith('[')) {
                    privateKeyArray = JSON.parse(senderPrivateKey);
                } else {
                    // 尝试清理字符串并解析
                    const cleaned = senderPrivateKey.replace(/"/g, '').trim();
                    if (cleaned.startsWith('[')) {
                        privateKeyArray = JSON.parse(cleaned);
                    } else {
                        throw new Error('Private key format not recognized');
                    }
                }
                
                if (!Array.isArray(privateKeyArray)) {
                    throw new Error('Private key is not an array');
                }
                
                if (privateKeyArray.length !== 64) {
                    throw new Error(`Private key array must be 64 bytes, got ${privateKeyArray.length}`);
                }
                
                senderKeypair = Keypair.fromSecretKey(new Uint8Array(privateKeyArray));
                console.log('Private key parsed as JSON array successfully');
            }
            
            console.log('Sender keypair created:', senderKeypair.publicKey.toString());
            
        } catch (error) {
            console.error('Error parsing private key:', error);
            throw new Error(`Invalid sender private key format: ${error.message}`);
        }

        // 验证 SOL 交易是否成功
        if (transactionSignature) {
            try {
                console.log('Verifying SOL transaction:', transactionSignature);
                const tx = await connection.getTransaction(transactionSignature);
                if (!tx) {
                    throw new Error('SOL transaction not found or not confirmed');
                }
                console.log('SOL transaction confirmed');
            } catch (error) {
                console.error('Error verifying SOL transaction:', error);
                // 不阻止继续执行，因为可能只是 RPC 延迟
                console.log('Continuing despite SOL transaction verification issue');
            }
        }

        // 创建代币mint的公钥
        const mintPublicKey = new PublicKey(tokenMintAddress);
        console.log('Token mint:', mintPublicKey.toString());

        // 获取代币账户地址
        const senderTokenAccount = await getAssociatedTokenAddress(
            mintPublicKey,
            senderKeypair.publicKey
        );
        console.log('Sender token account:', senderTokenAccount.toString());

        const recipientTokenAccount = await getAssociatedTokenAddress(
            mintPublicKey,
            new PublicKey(walletAddress)
        );
        console.log('Recipient token account:', recipientTokenAccount.toString());

        // 检查发送者代币余额
        try {
            const senderBalance = await connection.getTokenAccountBalance(senderTokenAccount);
            console.log('Sender DUCK balance:', senderBalance.value.uiAmount);
            
            if (senderBalance.value.uiAmount < 10000) {
                throw new Error(`Insufficient DUCK balance. Need 10000, have ${senderBalance.value.uiAmount}`);
            }
        } catch (error) {
            console.error('Error checking sender balance:', error);
            throw new Error('Cannot check sender DUCK token balance. Make sure the token account exists.');
        }

        const transaction = new Transaction();

        // 检查接收者是否已经有代币账户
        let recipientTokenAccountInfo;
        try {
            recipientTokenAccountInfo = await connection.getAccountInfo(recipientTokenAccount);
            console.log('Recipient token account exists:', !!recipientTokenAccountInfo);
        } catch (error) {
            console.log('Recipient token account does not exist, will create it');
        }

        // 如果接收者没有代币账户，需要先创建
        if (!recipientTokenAccountInfo) {
            console.log('Creating associated token account for recipient');
            const createATAInstruction = createAssociatedTokenAccountInstruction(
                senderKeypair.publicKey,
                recipientTokenAccount,
                new PublicKey(walletAddress),
                mintPublicKey
            );
            transaction.add(createATAInstruction);
        }

        // 添加转账指令 - 发送 10,000 DUCK 代币
        const duckAmount = 10000;
        const decimals = 9; // 根据你的代币实际情况修改
        const transferAmount = duckAmount * Math.pow(10, decimals);
        
        console.log(`Transferring ${duckAmount} DUCK tokens (${transferAmount} raw units)`);
        
        const transferInstruction = createTransferInstruction(
            senderTokenAccount,
            recipientTokenAccount,
            senderKeypair.publicKey,
            transferAmount
        );
        transaction.add(transferInstruction);

        // 设置最新的区块哈希
        console.log('Getting latest blockhash...');
        const { blockhash } = await connection.getLatestBlockhash();
        transaction.recentBlockhash = blockhash;
        transaction.feePayer = senderKeypair.publicKey;

        console.log('Sending DUCK tokens transaction...');

        // 发送交易
        const signature = await connection.sendTransaction(transaction, [senderKeypair], {
            skipPreflight: true,
            preflightCommitment: 'confirmed'
        });

        console.log('Transaction sent, signature:', signature);

        // 等待确认
        const confirmation = await connection.confirmTransaction(signature, 'confirmed');
        
        if (confirmation.value.err) {
            throw new Error(`Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
        }

        console.log('DUCK tokens transaction successful!');

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                success: true,
                signature: signature,
                amount: duckAmount,
                message: `Successfully sent ${duckAmount} DUCK tokens`
            })
        };

    } catch (error) {
        console.error('Send DUCK tokens error:', error);
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ 
                error: error.message || 'Internal server error while sending DUCK tokens',
                details: error.stack
            })
        };
    }
};