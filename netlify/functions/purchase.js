const { Connection, PublicKey, Keypair, Transaction, SystemProgram } = require('@solana/web3.js');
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
        const { walletAddress } = JSON.parse(event.body);
        
        if (!walletAddress) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ error: 'Wallet address is required' })
            };
        }

        console.log('Processing purchase for:', walletAddress);

        // 从环境变量获取配置
        const recipientWallet = process.env.RECIPIENT_WALLET;
        const rpcUrl = process.env.RPC_URL;

        if (!recipientWallet) {
            throw new Error('Missing RECIPIENT_WALLET environment variable');
        }
        if (!rpcUrl) {
            throw new Error('Missing RPC_URL environment variable');
        }

        // 创建连接
        const connection = new Connection(rpcUrl, 'confirmed');
        console.log('Connected to RPC:', rpcUrl);

        // 创建简单的 SOL 转账交易
        const transaction = new Transaction();

        // 添加SOL转账指令（用户支付0.013 SOL）
        const solTransferInstruction = SystemProgram.transfer({
            fromPubkey: new PublicKey(walletAddress),
            toPubkey: new PublicKey(recipientWallet),
            lamports: 0.015 * 1e9 // 0.015 SOL in lamports
        });

        transaction.add(solTransferInstruction);

        // 设置交易参数
        const { blockhash } = await connection.getLatestBlockhash();
        transaction.recentBlockhash = blockhash;
        transaction.feePayer = new PublicKey(walletAddress);

        console.log('Transaction created:', {
            from: walletAddress,
            to: recipientWallet,
            amount: '0.015 SOL',
            blockhash: blockhash
        });

        // 序列化交易
        const serializedTransaction = transaction.serialize({
            requireAllSignatures: false,
            verifySignatures: false
        });

        const base64Transaction = serializedTransaction.toString('base64');

        console.log('Purchase transaction created successfully');

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                success: true,
                transaction: base64Transaction,
                message: 'Purchase transaction created. User will pay 0.015 SOL and receive 10,000 DUCK tokens.'
            })
        };

    } catch (error) {
        console.error('Purchase error:', error);
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ 
                error: error.message || 'Internal server error during purchase',
                details: error.stack
            })
        };
    }
};